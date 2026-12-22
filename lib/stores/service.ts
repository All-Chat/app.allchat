/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   ONLINE STORES → WHATSAPP (Shopify + WooCommerce)
   ----------------------------------------------------------------------------
   Store webhooks become StoreOrders / StoreCarts, and each event can send one of
   the account's approved WhatsApp templates:
     order_confirmation · cod_verification (Confirm / Cancel buttons) · payment_received
     shipped · delivered · cart_recovery · order_cancelled
   Every message is sent once per order and event (claimed atomically), skips
   opted-out numbers, and goes through sendTemplateForUser (wallet check + log).
   ============================================================================ */

import { connectDB } from "../mongodb";
import StoreConnection from "../../models/StoreConnection";
import StoreOrder from "../../models/StoreOrder";
import StoreCart from "../../models/StoreCart";
import { decryptSecret } from "../totp";
import { sendTemplateForUser, sendTextForUser, normalizePhone } from "../integrations/server";
import { getOptOutSet } from "../drip";
import { checkLimit, incrementUsage } from "../limits";
import { isAppBlocked } from "../integration-access";
import { shopifyTagOrder, shopifyOrderContact, type ShopifyCreds } from "./shopify";
import { wooAddNote, wooGetOrder, wooTracking, type WooCreds } from "./woocommerce";

export type StoreEvent =
  | "order_confirmation"
  | "cod_verification"
  | "payment_received"
  | "shipped"
  | "delivered"
  | "cart_recovery"
  | "order_cancelled";

export const STORE_EVENTS: { id: StoreEvent; label: string; hint: string; platforms: ("shopify" | "woocommerce")[] }[] = [
  { id: "order_confirmation", label: "Order confirmation", hint: "When a new order is placed (online-paid orders; COD orders get the COD message instead if it's on).", platforms: ["shopify", "woocommerce"] },
  { id: "cod_verification", label: "COD verification", hint: "Asks Cash-on-Delivery customers to confirm. The template needs two quick-reply buttons: Confirm first, Cancel second.", platforms: ["shopify", "woocommerce"] },
  { id: "payment_received", label: "Payment received", hint: "When an order is paid.", platforms: ["shopify", "woocommerce"] },
  { id: "shipped", label: "Shipped", hint: "Shopify: when an order is fulfilled. WooCommerce: when an order is marked Completed (or Shipped).", platforms: ["shopify", "woocommerce"] },
  { id: "delivered", label: "Delivered", hint: "When the courier marks the shipment delivered.", platforms: ["shopify"] },
  { id: "cart_recovery", label: "Cart recovery", hint: "Shopify: abandoned checkouts. WooCommerce: orders left unpaid (pending payment). Sent once, after the delay below.", platforms: ["shopify", "woocommerce"] },
  { id: "order_cancelled", label: "Order cancelled", hint: "When an order is cancelled.", platforms: ["shopify", "woocommerce"] },
];

/** What a template {{n}} can be filled with. */
export const STORE_VARIABLES: { id: string; label: string }[] = [
  { id: "customer_name", label: "Customer name" },
  { id: "first_name", label: "Customer first name" },
  { id: "order_number", label: "Order number" },
  { id: "total", label: "Order total (with currency)" },
  { id: "items", label: "Items" },
  { id: "store_name", label: "Store name" },
  { id: "payment_method", label: "Payment method" },
  { id: "tracking_number", label: "Tracking number" },
  { id: "tracking_url", label: "Tracking link" },
  { id: "courier", label: "Courier" },
  { id: "order_status_url", label: "Order status link" },
  { id: "checkout_url", label: "Checkout / payment link" },
];

export const COD_PREFIX = "storecod:";

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
};

export function storeCreds<T = any>(conn: any): T {
  return JSON.parse(decryptSecret(conn.credentialsEnc)) as T;
}

/* ------------------------------------------------------------------ sending */

export function variablesFor(conn: any, src: any): Record<string, string> {
  const name = String(src.customerName || "").trim();
  return {
    customer_name: name || "there",
    first_name: name.split(/\s+/)[0] || "there",
    order_number: String(src.orderNumber || ""),
    total: src.total ? money(Number(src.total), src.currency || conn.currency) : "",
    items: String(src.items || "").slice(0, 300),
    store_name: conn.storeName || "",
    payment_method: String(src.paymentMethod || ""),
    tracking_number: String(src.tracking?.number || ""),
    tracking_url: String(src.tracking?.url || ""),
    courier: String(src.tracking?.company || ""),
    order_status_url: String(src.statusUrl || ""),
    checkout_url: String(src.url || src.checkoutUrl || ""),
  };
}

/** URL-button suffix: a full link becomes its path + query (the template holds the domain). */
export function urlSuffix(value: string) {
  try {
    const u = new URL(value);
    return `${u.pathname.replace(/^\//, "")}${u.search}`;
  } catch {
    return value;
  }
}

/** Send one event's template. Returns null when the event is off, or the send result. */
export async function sendStoreTemplate(
  conn: any,
  event: StoreEvent,
  to: string,
  src: any,
  extraButtons: { index: number; type: "quick_reply"; payload: string }[] = []
) {
  const cfg = conn.events?.[event];
  if (!cfg?.enabled || !cfg.templateName) return null;
  const lim = await checkLimit(conn.userId, "storeMessages");
  if (!lim.allowed) throw new Error(`Store message limit reached (${lim.limit} per ${lim.period}). Ask your admin to raise it.`);
  const vars = variablesFor(conn, src);
  const buttons: any[] = [...extraButtons];
  if (cfg.urlButton && vars[cfg.urlButton]) buttons.push({ index: extraButtons.length, type: "url", text: urlSuffix(vars[cfg.urlButton]) });
  const sent = await sendTemplateForUser({
    userId: conn.userId,
    to,
    templateName: cfg.templateName,
    language: cfg.templateLanguage || undefined,
    variables: (cfg.variables || []).map((v: string) => vars[v] ?? ""),
    contactName: vars.customer_name,
    phoneNumberId: conn.phoneNumberId || undefined,
    source: `store:${conn.platform}:${event}`,
    buttons,
  });
  await incrementUsage(conn.userId, "storeMessages");
  return sent;
}

/**
 * Send an event for an order once. The event is claimed on the order first, so webhook
 * retries and repeated updates never send it twice.
 */
async function sendOrderEvent(conn: any, order: any, event: StoreEvent) {
  const cfg = conn.events?.[event];
  if (!cfg?.enabled || !cfg.templateName || !order.phone) return false;
  const claimed = await StoreOrder.updateOne(
    { _id: order._id, "messages.event": { $ne: event } },
    { $push: { messages: { event, at: new Date(), ok: false, error: "sending", template: cfg.templateName } } }
  );
  if (!claimed.modifiedCount) return false;

  let error = "";
  try {
    if ((await getOptOutSet(conn.userId)).has(order.phone)) error = "Customer opted out of WhatsApp messages";
    else {
      const buttons =
        event === "cod_verification"
          ? [
              { index: 0, type: "quick_reply" as const, payload: `${COD_PREFIX}yes:${order._id}` },
              { index: 1, type: "quick_reply" as const, payload: `${COD_PREFIX}no:${order._id}` },
            ]
          : [];
      await sendStoreTemplate(conn, event, order.phone, order, buttons);
    }
  } catch (e: any) {
    error = String(e?.message || "Send failed").slice(0, 300);
  }
  await StoreOrder.updateOne(
    { _id: order._id },
    { $set: { "messages.$[m].ok": !error, "messages.$[m].error": error, ...(event === "cod_verification" && !error ? { "cod.status": "asked", "cod.askedAt": new Date() } : {}) } },
    { arrayFilters: [{ "m.event": event }] }
  );
  if (!error) await StoreConnection.updateOne({ _id: conn._id }, { $inc: { "stats.messages": 1 } });
  else console.warn(`[Stores] ${event} for order ${order.orderNumber}: ${error}`);
  return !error;
}

/* ------------------------------------------------------------------ store orders */

async function saveOrder(conn: any, data: any) {
  const doc: any = await StoreOrder.findOneAndUpdate(
    { connectionId: String(conn._id), remoteId: String(data.remoteId) },
    {
      $set: data,
      $setOnInsert: { userId: conn.userId, connectionId: String(conn._id), platform: conn.platform },
    },
    { upsert: true, returnDocument: "after", includeResultMetadata: true }
  );
  const created = !doc?.lastErrorObject?.updatedExisting;
  if (created) await StoreConnection.updateOne({ _id: conn._id }, { $inc: { "stats.orders": 1 } });
  return { order: doc.value, created };
}

const itemsText = (lines: any[], nameKey = "title") =>
  (lines || [])
    .slice(0, 10)
    .map((l: any) => `${l.quantity || 1} × ${l[nameKey] || l.name || "item"}`)
    .join(", ");

/** A recovered cart: mark it, and count it if we reminded the customer. */
async function markRecovered(conn: any, remoteId: string) {
  const cart: any = await StoreCart.findOneAndUpdate(
    { connectionId: String(conn._id), remoteId, status: { $in: ["open", "reminded"] } },
    { $set: { recoveredAt: new Date() } },
    { returnDocument: "before" }
  );
  if (!cart) return;
  await StoreCart.updateOne({ _id: cart._id }, { $set: { status: "recovered" } });
  if (cart.status === "reminded") await StoreConnection.updateOne({ _id: conn._id }, { $inc: { "stats.cartsRecovered": 1 } });
}

async function upsertCart(conn: any, data: any) {
  const delay = Math.min(1440, Math.max(15, Number(conn.cartDelayMinutes) || 60));
  await StoreCart.updateOne(
    { connectionId: String(conn._id), remoteId: String(data.remoteId), status: "open" },
    { $set: { ...data, remindAt: new Date(Date.now() + delay * 60_000) }, $setOnInsert: { userId: conn.userId, platform: conn.platform } },
    { upsert: true }
  ).catch((e: any) => {
    if (e?.code !== 11000) throw e; // already reminded / recovered: leave it alone
  });
}

/* ------------------------------------------------------------------ Shopify webhooks */

export const isShopifyCod = (o: any) => (o.payment_gateway_names || [o.gateway]).some((g: any) => /cash on delivery|\bcod\b/i.test(String(g || "")));

function shopifyContact(conn: any, o: any) {
  const phone = normalizePhone(o.phone || o.customer?.phone || o.shipping_address?.phone || o.billing_address?.phone, conn.defaultCountryCode);
  const name =
    [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(" ") ||
    o.shipping_address?.name ||
    [o.billing_address?.first_name, o.billing_address?.last_name].filter(Boolean).join(" ");
  return { phone, name: String(name || "").trim() };
}

export function shopifyOrderData(conn: any, o: any) {
  const { phone, name } = shopifyContact(conn, o);
  return {
    // The text id ("gid://shopify/Order/123…") can't lose digits the way a big JSON number can.
    remoteId: String(o.admin_graphql_api_id || "").split("/").pop() || String(o.id),
    orderNumber: String(o.name || o.order_number || o.id),
    customerName: name,
    phone,
    email: o.email || o.contact_email || "",
    total: Number(o.total_price || 0),
    currency: o.currency || o.presentment_currency || conn.currency,
    items: itemsText(o.line_items),
    paymentMethod: (o.payment_gateway_names || []).join(", "),
    isCod: isShopifyCod(o),
    financialStatus: o.financial_status || "",
    status: o.cancelled_at ? "cancelled" : o.fulfillment_status || "open",
    statusUrl: o.order_status_url || "",
    placedAt: o.created_at ? new Date(o.created_at) : new Date(),
  };
}

export async function handleShopifyWebhook(conn: any, topic: string, p: any) {
  await StoreConnection.updateOne({ _id: conn._id }, { $set: { "stats.lastWebhookAt": new Date() } });

  if (topic === "app/uninstalled") {
    await StoreConnection.updateOne({ _id: conn._id }, { $set: { status: "ERROR", lastError: "The app was uninstalled from the Shopify store. Install it again, then press Reconnect." } });
    return;
  }

  if (topic === "orders/create") {
    const { order } = await saveOrder(conn, shopifyOrderData(conn, p));
    if (p.checkout_token) await markRecovered(conn, String(p.checkout_token));
    if (order.isCod && conn.events?.cod_verification?.enabled) await sendOrderEvent(conn, order, "cod_verification");
    else await sendOrderEvent(conn, order, "order_confirmation");
    return;
  }
  if (topic === "orders/paid") {
    const { order } = await saveOrder(conn, shopifyOrderData(conn, p));
    if (!order.isCod) await sendOrderEvent(conn, order, "payment_received");
    return;
  }
  if (topic === "orders/cancelled") {
    const { order } = await saveOrder(conn, shopifyOrderData(conn, p));
    await sendOrderEvent(conn, order, "order_cancelled");
    return;
  }

  if (topic === "fulfillments/create" || topic === "fulfillments/update") {
    const orderId = String(p.order_id || "");
    let order: any = await StoreOrder.findOne({ connectionId: String(conn._id), remoteId: orderId });
    if (!order) {
      // Placed before the store was connected: look the order up on Shopify.
      const o = await shopifyOrderContact(conn.storeUrl.replace(/^https:\/\//, ""), storeCreds<ShopifyCreds>(conn), orderId).catch(() => null);
      if (!o) return;
      const name = [o.customer?.firstName, o.customer?.lastName].filter(Boolean).join(" ") || [o.shippingAddress?.firstName, o.shippingAddress?.lastName].filter(Boolean).join(" ");
      ({ order } = await saveOrder(conn, {
        remoteId: orderId,
        orderNumber: o.name,
        customerName: name,
        phone: normalizePhone(o.phone || o.customer?.phone || o.shippingAddress?.phone || o.billingAddress?.phone, conn.defaultCountryCode),
        email: o.email || "",
        total: Number(o.totalPriceSet?.shopMoney?.amount || 0),
        currency: o.totalPriceSet?.shopMoney?.currencyCode || conn.currency,
        statusUrl: o.statusPageUrl || "",
      }));
    }
    const tracking = {
      number: String(p.tracking_number || (p.tracking_numbers || [])[0] || ""),
      url: String(p.tracking_url || (p.tracking_urls || [])[0] || ""),
      company: String(p.tracking_company || ""),
    };
    await StoreOrder.updateOne({ _id: order._id }, { $set: { tracking, status: p.shipment_status === "delivered" ? "delivered" : "shipped" } });
    order.tracking = tracking;
    if (topic === "fulfillments/create" || p.status === "success") await sendOrderEvent(conn, order, "shipped");
    if (p.shipment_status === "delivered") await sendOrderEvent(conn, order, "delivered");
    return;
  }

  if (topic === "checkouts/create" || topic === "checkouts/update") {
    const token = String(p.token || p.id || "");
    if (!token) return;
    if (p.completed_at) return markRecovered(conn, token);
    const { phone, name } = shopifyContact(conn, p);
    if (!phone || !p.abandoned_checkout_url) return;
    await upsertCart(conn, {
      remoteId: token,
      customerName: name,
      phone,
      total: Number(p.total_price || 0),
      currency: p.currency || p.presentment_currency || conn.currency,
      items: itemsText(p.line_items),
      url: p.abandoned_checkout_url,
    });
  }
}

/* ------------------------------------------------------------------ WooCommerce webhooks */

const WOO_PAID = ["processing", "completed", "on-hold"];

export function wooOrderData(conn: any, o: any) {
  const b = o.billing || {};
  const s = o.shipping || {};
  return {
    remoteId: String(o.id),
    orderNumber: `#${o.number || o.id}`,
    customerName: [b.first_name, b.last_name].filter(Boolean).join(" ") || [s.first_name, s.last_name].filter(Boolean).join(" "),
    phone: normalizePhone(b.phone || s.phone, conn.defaultCountryCode),
    email: b.email || "",
    total: Number(o.total || 0),
    currency: o.currency || conn.currency,
    items: itemsText(o.line_items, "name"),
    paymentMethod: o.payment_method_title || o.payment_method || "",
    isCod: o.payment_method === "cod",
    financialStatus: o.date_paid ? "paid" : o.status === "pending" ? "pending" : "",
    status: o.status || "",
    tracking: wooTracking(o),
    placedAt: o.date_created_gmt ? new Date(`${o.date_created_gmt}Z`) : new Date(),
  };
}

export async function handleWooWebhook(conn: any, topic: string, o: any) {
  await StoreConnection.updateOne({ _id: conn._id }, { $set: { "stats.lastWebhookAt": new Date() } });
  if (!o?.id || !String(topic).startsWith("order.")) return;

  const before: any = await StoreOrder.findOne({ connectionId: String(conn._id), remoteId: String(o.id) }).select("status").lean();
  const { order } = await saveOrder(conn, wooOrderData(conn, o));
  const status = String(o.status || "");
  const prev = String(before?.status || "");

  // Waiting for an online payment: a cart-recovery candidate (payment link).
  if (status === "pending") {
    if (order.phone && o.payment_url) {
      await upsertCart(conn, { remoteId: String(o.id), customerName: order.customerName, phone: order.phone, total: order.total, currency: order.currency, items: order.items, url: o.payment_url });
    }
    return;
  }

  if (WOO_PAID.includes(status) || status === "shipped" || status === "completed") await markRecovered(conn, String(o.id));

  if (WOO_PAID.includes(status) && !WOO_PAID.includes(prev)) {
    if (order.isCod && conn.events?.cod_verification?.enabled) await sendOrderEvent(conn, order, "cod_verification");
    else await sendOrderEvent(conn, order, "order_confirmation");
    if (!order.isCod && o.date_paid) await sendOrderEvent(conn, order, "payment_received");
  }
  if ((status === "completed" || status === "shipped") && prev !== status) await sendOrderEvent(conn, order, "shipped");
  if (status === "cancelled" && prev !== "cancelled") await sendOrderEvent(conn, order, "order_cancelled");
}

/* ------------------------------------------------------------------ COD replies */

/** A customer pressed Confirm / Cancel on a COD message. Returns true when it was one of ours. */
export async function handleCodReply(userId: string, from: string, payload: string) {
  if (!String(payload || "").startsWith(COD_PREFIX)) return false;
  const [, answer, orderId] = String(payload).split(":");
  await connectDB();
  const order: any = await StoreOrder.findOne({ _id: orderId, userId: String(userId) }).catch(() => null);
  if (!order) return true;
  const conn: any = await StoreConnection.findById(order.connectionId);
  const yes = answer === "yes";

  if (order.cod?.status === "confirmed" || order.cod?.status === "cancelled") {
    await sendTextForUser({ userId: String(userId), to: from, text: `We already have your answer for order ${order.orderNumber}. Thank you!`, source: "store:cod" }).catch(() => {});
    return true;
  }
  await StoreOrder.updateOne({ _id: order._id }, { $set: { "cod.status": yes ? "confirmed" : "cancelled", "cod.answeredAt": new Date() } });

  // Tell the store, so the team sees it on the order.
  if (conn) {
    try {
      if (conn.platform === "shopify")
        await shopifyTagOrder(conn.storeUrl.replace(/^https:\/\//, ""), storeCreds<ShopifyCreds>(conn), order.remoteId, [yes ? "COD confirmed" : "COD cancelled by customer"]);
      else
        await wooAddNote(conn.storeUrl, storeCreds<WooCreds>(conn), order.remoteId, yes ? "Customer confirmed this COD order on WhatsApp." : "Customer asked to cancel this COD order on WhatsApp.");
    } catch (e: any) {
      console.warn("[Stores] COD note on store failed:", e?.message);
    }
  }
  const text = yes
    ? `Thank you! Your order ${order.orderNumber} is confirmed and will be on its way soon.`
    : `Got it. We've let the store know you want to cancel order ${order.orderNumber}.`;
  await sendTextForUser({ userId: String(userId), to: from, text, phoneNumberId: conn?.phoneNumberId || undefined, source: "store:cod" }).catch((e: any) =>
    console.warn("[Stores] COD reply failed:", e?.message)
  );
  return true;
}

/* ------------------------------------------------------------------ cart reminders */

/** Every minute (e-commerce worker): remind carts whose delay has passed. */
export async function runDueCartReminders() {
  await connectDB();
  // Carts older than 3 days without a reminder are too late to chase.
  await StoreCart.updateMany({ status: "open", createdAt: { $lt: new Date(Date.now() - 3 * 86_400_000) } }, { $set: { status: "expired" } });
  const due: any[] = await StoreCart.find({ status: "open", remindAt: { $lte: new Date() } }).limit(30).lean();
  let sent = 0;
  for (const c of due) {
    const claimed = await StoreCart.updateOne({ _id: c._id, status: "open" }, { $set: { status: "reminded", remindedAt: new Date() } });
    if (!claimed.modifiedCount) continue;
    const conn: any = await StoreConnection.findById(c.connectionId).select("+webhookSecret");
    const fail = (error: string, status = "failed") => StoreCart.updateOne({ _id: c._id }, { $set: { status, error } });
    if (!conn || !conn.enabled) {
      await fail("Store is off or disconnected", "expired");
      continue;
    }
    if (await isAppBlocked(conn.userId, conn.platform)) {
      await fail("This app isn't available on the account's plan", "expired");
      continue;
    }
    if (!conn.events?.cart_recovery?.enabled) {
      await fail("Cart recovery is off", "expired");
      continue;
    }
    try {
      // WooCommerce: only remind if the order is still unpaid.
      if (c.platform === "woocommerce") {
        const o = await wooGetOrder(conn.storeUrl, storeCreds<WooCreds>(conn), c.remoteId);
        if (o?.status !== "pending") {
          await StoreCart.updateOne({ _id: c._id }, { $set: { status: WOO_PAID.includes(o?.status) || o?.status === "completed" ? "recovered" : "expired", recoveredAt: new Date() } });
          continue;
        }
      }
      if ((await getOptOutSet(conn.userId)).has(c.phone)) {
        await fail("Customer opted out of WhatsApp messages", "expired");
        continue;
      }
      await sendStoreTemplate(conn, "cart_recovery", c.phone, { ...c, orderNumber: c.platform === "woocommerce" ? `#${c.remoteId}` : "" });
      await StoreConnection.updateOne({ _id: conn._id }, { $inc: { "stats.messages": 1 } });
      sent++;
    } catch (e: any) {
      await fail(String(e?.message || "Send failed").slice(0, 300));
    }
  }
  return sent;
}

/** A store event the webhook already checked (e-commerce worker). */
export async function handleStoreEvent(connectionId: string, topic: string, body: any) {
  await connectDB();
  const conn: any = await StoreConnection.findById(connectionId).select("+webhookToken +webhookSecret");
  if (!conn) return;
  await (conn.platform === "shopify" ? handleShopifyWebhook(conn, topic, body) : handleWooWebhook(conn, topic, body));
}
