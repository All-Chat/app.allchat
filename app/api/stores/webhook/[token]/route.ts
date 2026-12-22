/* eslint-disable @typescript-eslint/no-explicit-any */
// Shopify and WooCommerce call this address with order / fulfillment / checkout events.
// The token in the path finds the store; the signature proves the event really came from it.
// We answer straight away (Shopify allows 5 seconds) and send WhatsApp messages just after.
import { NextResponse, after } from "next/server";
import { connectDB } from "@/lib/mongodb";
import StoreConnection from "@/models/StoreConnection";
import { verifyShopifyWebhook } from "@/lib/stores/shopify";
import { verifyWooWebhook } from "@/lib/stores/woocommerce";
import { handleShopifyWebhook, handleWooWebhook, storeCreds } from "@/lib/stores/service";
import { isAppBlocked } from "@/lib/integration-access";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const raw = await req.text();
  await connectDB();
  const conn: any = await StoreConnection.findOne({ webhookToken: token }).select("+webhookToken +webhookSecret");
  if (!conn) return NextResponse.json({ ok: false }, { status: 404 });
  // Blocked by the admin: accept the event (so the store doesn't retry or switch the webhook off) but do nothing.
  if (await isAppBlocked(conn.userId, conn.platform)) return NextResponse.json({ ok: true, skipped: "not available on this plan" });

  if (conn.platform === "shopify") {
    const secret = storeCreds(conn).clientSecret || "";
    if (!verifyShopifyWebhook(raw, req.headers.get("x-shopify-hmac-sha256"), secret)) return NextResponse.json({ ok: false, error: "Bad signature" }, { status: 401 });
    const topic = req.headers.get("x-shopify-topic") || "";
    if (!conn.enabled && topic !== "app/uninstalled") return NextResponse.json({ ok: true, skipped: "store is off" });
    let body: any = {};
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    after(() => handleShopifyWebhook(conn, topic, body).catch((e) => console.error(`[Stores] Shopify ${topic}:`, e?.message)));
    return NextResponse.json({ ok: true });
  }

  // WooCommerce pings the address once when the webhook is created (form body "webhook_id=…").
  if (!raw.trim().startsWith("{")) return NextResponse.json({ ok: true });
  if (!verifyWooWebhook(raw, req.headers.get("x-wc-webhook-signature"), conn.webhookSecret)) return NextResponse.json({ ok: false, error: "Bad signature" }, { status: 401 });
  if (!conn.enabled) return NextResponse.json({ ok: true, skipped: "store is off" });
  const topic = req.headers.get("x-wc-webhook-topic") || "";
  let body: any = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  after(() => handleWooWebhook(conn, topic, body).catch((e) => console.error(`[Stores] WooCommerce ${topic}:`, e?.message)));
  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json({ ok: true, message: "AllChat store webhook. Events are sent here with POST." });
}
