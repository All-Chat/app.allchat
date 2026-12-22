/* eslint-disable @typescript-eslint/no-explicit-any */
// WooCommerce: REST API v3 with the store's consumer key / secret, order webhooks signed with
// our own secret, order notes and order lookups. https://woocommerce.github.io/woocommerce-rest-api-docs/

import crypto from "crypto";
import { StoreError } from "./shopify";

export interface WooCreds {
  consumerKey: string;
  consumerSecret: string;
  /** "pretty" = /wp-json/wc/v3/…, "plain" = /?rest_route=/wc/v3/… (sites without pretty permalinks). */
  style?: "pretty" | "plain";
}

/** "mystore.com", "https://mystore.com/shop/" or a /wp-admin URL → "https://mystore.com/shop". */
export function normalizeWooUrl(input: string): string | null {
  let s = String(input || "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.protocol !== "https:" && !local) return null; // keys travel in the URL: https only
    const path = u.pathname.replace(/\/(wp-admin|wp-json|wp-login\.php).*$/i, "").replace(/\/+$/, "");
    return `${u.protocol}//${u.host}${path}`;
  } catch {
    return null;
  }
}

function apiUrl(base: string, c: WooCreds, path: string, query: Record<string, string> = {}) {
  const auth = { consumer_key: c.consumerKey, consumer_secret: c.consumerSecret, ...query };
  if (c.style === "plain") return `${base}/?${new URLSearchParams({ rest_route: `/wc/v3/${path}`, ...auth })}`;
  return `${base}/wp-json/wc/v3/${path}?${new URLSearchParams(auth)}`;
}

export async function wooRequest<T = any>(base: string, c: WooCreds, path: string, init: { method?: string; body?: any; query?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(apiUrl(base, c, path, init.query), {
    method: init.method || "GET",
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text.slice(0, 200) };
  }
  if (!res.ok) {
    const code = data?.code || "";
    if (res.status === 401 || /woocommerce_rest_cannot|cannot_view|authentication/i.test(code))
      throw new StoreError("WooCommerce didn't accept these keys. Check the Consumer Key and Secret, and that the key has Read/Write permission.", 401);
    if (res.status === 404 && /rest_no_route/.test(code)) throw new StoreError("WooCommerce's REST API wasn't found at this address. Is WooCommerce installed and active?", 404);
    throw new StoreError(String(data?.message || `WooCommerce error (HTTP ${res.status})`).replace(/<[^>]+>/g, "").slice(0, 300), res.status);
  }
  return data as T;
}

/** Check the keys work and find which REST URL style the site uses. Returns store name + currency. */
export async function wooConnectCheck(base: string, c: WooCreds) {
  let style: "pretty" | "plain" = "pretty";
  try {
    await wooRequest(base, { ...c, style }, "orders", { query: { per_page: "1" } });
  } catch (e: any) {
    if (e?.status !== 404) throw e;
    style = "plain";
    await wooRequest(base, { ...c, style }, "orders", { query: { per_page: "1" } });
  }
  const creds = { ...c, style };
  let name = new URL(base).host;
  try {
    const root = await fetch(style === "plain" ? `${base}/?rest_route=/` : `${base}/wp-json/`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.json());
    if (root?.name) name = String(root.name);
  } catch {
    /* keep the host as the name */
  }
  const cur = await wooRequest(base, creds, "data/currencies/current").catch(() => null);
  return { style, name, currency: cur?.code || "" };
}

export const WOO_TOPICS = ["order.created", "order.updated"];

export async function wooRegisterWebhooks(base: string, c: WooCreds, deliveryUrl: string, secret: string) {
  // Remove AllChat webhooks left from an earlier connection.
  const existing: any[] = await wooRequest(base, c, "webhooks", { query: { per_page: "100" } }).catch(() => []);
  for (const w of existing || []) if (String(w.delivery_url || "").includes("/api/stores/webhook/")) await wooDeleteWebhook(base, c, String(w.id)).catch(() => {});
  const ids: string[] = [];
  for (const topic of WOO_TOPICS) {
    const w = await wooRequest(base, c, "webhooks", {
      method: "POST",
      body: { name: `AllChat WhatsApp (${topic})`, status: "active", topic, delivery_url: deliveryUrl, secret },
    });
    ids.push(String(w.id));
  }
  return ids;
}

export async function wooDeleteWebhook(base: string, c: WooCreds, id: string) {
  await wooRequest(base, c, `webhooks/${id}`, { method: "DELETE", query: { force: "true" } });
}

export async function wooAddNote(base: string, c: WooCreds, orderId: string, note: string) {
  await wooRequest(base, c, `orders/${orderId}/notes`, { method: "POST", body: { note, customer_note: false } });
}

export async function wooGetOrder(base: string, c: WooCreds, orderId: string) {
  return wooRequest(base, c, `orders/${orderId}`);
}

/** WooCommerce signs each webhook with our secret (base64 HMAC-SHA256 of the raw body). */
export function verifyWooWebhook(rawBody: string, signature: string | null, secret: string) {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Tracking details saved by common shipping plugins (Shipment Tracking, AfterShip, …). */
export function wooTracking(order: any): { number: string; url: string; company: string } {
  const meta: any[] = order?.meta_data || [];
  const get = (k: string) => meta.find((m) => m.key === k)?.value;
  const items = get("_wc_shipment_tracking_items");
  if (Array.isArray(items) && items.length) {
    const t = items[items.length - 1];
    return { number: String(t.tracking_number || ""), url: String(t.custom_tracking_link || ""), company: String(t.custom_tracking_provider || t.tracking_provider || "") };
  }
  const num = meta.find((m) => /tracking_?(number|no|id|code)$/i.test(String(m.key)) && typeof m.value === "string")?.value;
  const url = meta.find((m) => /tracking_?(url|link)$/i.test(String(m.key)) && typeof m.value === "string")?.value;
  const company = meta.find((m) => /(tracking_?provider|courier|carrier)$/i.test(String(m.key)) && typeof m.value === "string")?.value;
  return { number: String(num || ""), url: String(url || ""), company: String(company || "") };
}
