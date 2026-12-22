/* eslint-disable @typescript-eslint/no-explicit-any */
// Shopify: the store owner's own Dev Dashboard app (client credentials grant: Client ID + Secret
// → 24-hour Admin API token), webhooks for orders / fulfillments / checkouts, and order tags.
// GraphQL Admin API. https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant

import crypto from "crypto";

export class StoreError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export interface ShopifyCreds {
  clientId?: string;
  clientSecret?: string;
  /** An Admin API token from an older admin-created custom app (shpat_…), if the store still has one. */
  accessToken?: string;
}

/** Admin API version: the quarterly release from about two months ago (each is supported ~12 months). */
export function shopifyVersion() {
  if (/^\d{4}-(01|04|07|10)$/.test(process.env.SHOPIFY_API_VERSION || "")) return process.env.SHOPIFY_API_VERSION!;
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 2);
  const q = Math.floor(d.getUTCMonth() / 3) * 3 + 1;
  return `${d.getUTCFullYear()}-${String(q).padStart(2, "0")}`;
}

/** "mystore", "mystore.myshopify.com" or a full admin URL → "mystore.myshopify.com". */
export function normalizeShop(input: string): string | null {
  let s = String(input || "").trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const admin = String(input || "").match(/admin\.shopify\.com\/store\/([a-z0-9-]+)/i);
  if (admin) s = `${admin[1].toLowerCase()}.myshopify.com`;
  if (/^[a-z0-9][a-z0-9-]*$/.test(s)) s = `${s}.myshopify.com`;
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(s) ? s : null;
}

const tokenCache = new Map<string, { token: string; until: number }>();

/** A working Admin API token for the store. */
export async function shopifyToken(shop: string, c: ShopifyCreds): Promise<string> {
  if (c.accessToken) return c.accessToken;
  const key = `${shop}|${c.clientId}`;
  const hit = tokenCache.get(key);
  if (hit && hit.until > Date.now()) return hit.token;
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId || "", client_secret: c.clientSecret || "" }).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const msg = data.error_description || data.errors || data.error || `HTTP ${res.status}`;
    if (res.status === 404) throw new StoreError("Store not found. Check the store address (it ends in .myshopify.com).", 404);
    throw new StoreError(
      `Shopify didn't accept these app keys (${typeof msg === "string" ? msg : JSON.stringify(msg)}). Check the Client ID and Secret, and that the app is installed on this store.`,
      res.status
    );
  }
  tokenCache.set(key, { token: data.access_token, until: Date.now() + (Number(data.expires_in || 3600) - 300) * 1000 });
  return data.access_token;
}

export async function shopifyGql<T = any>(shop: string, c: ShopifyCreds, query: string, variables: any = {}): Promise<T> {
  const token = await shopifyToken(shop, c);
  const res = await fetch(`https://${shop}/admin/api/${shopifyVersion()}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) tokenCache.delete(`${shop}|${c.clientId}`);
    throw new StoreError(data?.errors?.[0]?.message || data?.errors || `Shopify error (HTTP ${res.status})`, res.status);
  }
  if (data.errors?.length) {
    const msg = data.errors.map((e: any) => e.message).join("; ");
    throw new StoreError(/access denied|ACCESS_DENIED/i.test(msg) ? `Shopify denied access: ${msg}. Add the missing scope to your app and release a new version.` : msg, 403);
  }
  return data.data as T;
}

export async function shopifyShop(shop: string, c: ShopifyCreds) {
  const d = await shopifyGql(shop, c, `{ shop { name currencyCode myshopifyDomain } }`);
  return { name: d.shop?.name || shop, currency: d.shop?.currencyCode || "" };
}

export const SHOPIFY_TOPICS = [
  "ORDERS_CREATE",
  "ORDERS_PAID",
  "ORDERS_CANCELLED",
  "FULFILLMENTS_CREATE",
  "FULFILLMENTS_UPDATE",
  "CHECKOUTS_CREATE",
  "CHECKOUTS_UPDATE",
  "APP_UNINSTALLED",
];

/** Subscribe our webhook address to every topic. Returns the subscription ids and any topics Shopify refused. */
export async function shopifyRegisterWebhooks(shop: string, c: ShopifyCreds, uri: string) {
  const ids: string[] = [];
  const refused: string[] = [];
  // Drop older subscriptions to the same address first, so reconnecting doesn't double up.
  const existing = await shopifyGql(shop, c, `{ webhookSubscriptions(first: 100) { nodes { id uri } } }`).catch(() => null);
  for (const n of existing?.webhookSubscriptions?.nodes || []) {
    if (String(n.uri || "").startsWith(uri.split("/api/stores/webhook/")[0] + "/api/stores/webhook/")) await shopifyDeleteWebhook(shop, c, n.id).catch(() => {});
  }
  for (const topic of SHOPIFY_TOPICS) {
    const d = await shopifyGql(
      shop,
      c,
      `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { webhookSubscription { id } userErrors { field message } }
      }`,
      { topic, sub: { uri, format: "JSON" } }
    ).catch((e) => ({ error: e.message }));
    const r = (d as any)?.webhookSubscriptionCreate;
    if (r?.webhookSubscription?.id) ids.push(r.webhookSubscription.id);
    else refused.push(`${topic.toLowerCase().replace("_", "/")}: ${(d as any)?.error || r?.userErrors?.[0]?.message || "refused"}`);
  }
  return { ids, refused };
}

export async function shopifyDeleteWebhook(shop: string, c: ShopifyCreds, id: string) {
  await shopifyGql(shop, c, `mutation($id: ID!) { webhookSubscriptionDelete(id: $id) { deletedWebhookSubscriptionId } }`, { id });
}

export async function shopifyTagOrder(shop: string, c: ShopifyCreds, orderId: string, tags: string[]) {
  const d = await shopifyGql(shop, c, `mutation($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { message } } }`, {
    id: `gid://shopify/Order/${orderId}`,
    tags,
  });
  const err = d?.tagsAdd?.userErrors?.[0]?.message;
  if (err) throw new StoreError(err);
}

/** Order contact details, for a fulfillment of an order placed before the store was connected. */
export async function shopifyOrderContact(shop: string, c: ShopifyCreds, orderId: string) {
  const d = await shopifyGql(
    shop,
    c,
    `query($id: ID!) { order(id: $id) { name phone email statusPageUrl totalPriceSet { shopMoney { amount currencyCode } }
       customer { firstName lastName phone } shippingAddress { phone firstName lastName } billingAddress { phone } } }`,
    { id: `gid://shopify/Order/${orderId}` }
  );
  return d?.order || null;
}

/** Shopify signs each webhook with the app's Client Secret (base64 HMAC-SHA256 of the raw body). */
export function verifyShopifyWebhook(rawBody: string, hmac: string | null, secret: string) {
  if (!hmac || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(hmac);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
