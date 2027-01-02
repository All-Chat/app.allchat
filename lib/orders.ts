/* eslint-disable @typescript-eslint/no-explicit-any */
/* ============================================================================
   WHATSAPP ORDER ENGINE
   ----------------------------------------------------------------------------
   1. Customer sends a cart order          -> saveWhatsAppOrder + onOrderReceived
      - order number (#AC-1001), stock check, "order received" reply
      - asks for the delivery address (next chat reply is saved)
   2. Address reply                        -> handleCheckoutReply
      - asks how to pay: Cash on delivery / Pay online (buttons)
   3. Payment choice                       -> choosePayment
      - COD: order placed;  Online: Razorpay payment link
   4. Razorpay webhook / manual check      -> markOrderPaid
   5. Team updates status                  -> changeOrderStatus
      - stock reduced on confirm, restored on cancel, Meta availability synced
      - customer notified: text inside the 24h window, approved UTILITY
        template after it
   ============================================================================ */

import mongoose from "mongoose";
import Order from "@/models/Order";
import Product from "@/models/Product";
import Message from "@/models/Message";
import Template from "@/models/Template";
import Transaction from "@/models/Transaction";
import { deductBalance, hasSufficientBalanceForCategory } from "@/lib/billing";
import { chargeNormalMessage } from "@/lib/normal-messages";
import User from "@/models/User";
import CommerceSettings from "@/models/CommerceSettings";
import { COMMERCE_GRAPH_VERSION, resolveWhatsAppCredentials } from "@/lib/commerce";
import { pushProductsToMeta } from "@/lib/catalog-sync";
import { pointsForPayment, takeBackForOrder } from "@/lib/loyalty";
import { withTrackedButtons } from "@/lib/link-tracking";
import { trackOrder } from "@/lib/sales-tracking";

export type OrderStatus = "NEW" | "CONFIRMED" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export interface SendContext {
  userId: string;
  phoneNumberId: string;
  token: string;
}

const CURRENCY_SYMBOL: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£" };

export function formatMoney(amount: number, currency = "INR") {
  const symbol = CURRENCY_SYMBOL[currency] ?? `${currency} `;
  return `${symbol}${Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function event(type: string, text: string, by = "system") {
  return { at: new Date(), type, text, by };
}

/* ---------------------------------------------------------------- settings */

export async function getCommerceSettings(userId: string, withSecrets = false) {
  let query = CommerceSettings.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (withSecrets) query = query.select("+razorpayKeySecret +razorpayWebhookSecret");
  return (await query.lean()) as any;
}

async function nextOrderNumber(userId: string): Promise<string> {
  // Make sure the settings document exists with its defaults (nextOrderNumber 1001)…
  await getCommerceSettings(userId);
  // …then take the current number and increment atomically.
  const settings: any = await CommerceSettings.findOneAndUpdate(
    { userId },
    { $inc: { nextOrderNumber: 1 } },
    { new: false }
  ).lean();
  const prefix = String(settings?.orderPrefix || "AC").toUpperCase();
  return `${prefix}-${settings?.nextOrderNumber ?? 1001}`;
}

/* ---------------------------------------------------------------- sending */

async function graphPost(ctx: SendContext, payload: any) {
  const res = await fetch(
    `https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${ctx.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...(await withTrackedButtons(ctx.phoneNumberId, payload)) }),
    }
  );
  const data = await res.json().catch(() => ({}));
  const wamid = data?.messages?.[0]?.id;
  if (!res.ok || !wamid) {
    const details = data?.error?.error_data?.details;
    const error: any = new Error(
      `${data?.error?.message || `WhatsApp send failed (HTTP ${res.status})`}${details ? ` — ${details}` : ""}`
    );
    error.code = data?.error?.code;
    throw error;
  }
  return String(wamid);
}

async function logOutgoing(ctx: SendContext, phone: string, text: string, wamid: string, extra: any = {}) {
  await Message.create({
    userId: ctx.userId,
    phone,
    text,
    direction: "out",
    messageType: "text",
    whatsappMessageId: wamid,
    status: "sent",
    whatsappPhoneNumberId: ctx.phoneNumberId,
    ...extra,
  }).catch((e: any) => console.warn("Order message log failed:", e?.message));
}

export async function sendOrderText(ctx: SendContext, phone: string, text: string) {
  const wamid = await graphPost(ctx, { to: phone, type: "text", text: { body: text.slice(0, 4096) } });
  await logOutgoing(ctx, phone, text, wamid);
  return wamid;
}

async function sendOrderButtons(
  ctx: SendContext,
  phone: string,
  body: string,
  buttons: { id: string; title: string }[]
) {
  const wamid = await graphPost(ctx, {
    to: phone,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({
          type: "reply",
          reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) },
        })),
      },
    },
  });
  await logOutgoing(ctx, phone, `${body}\n[${buttons.map((b) => b.title).join(" | ")}]`, wamid, {
    messageType: "interactive",
  });
  return wamid;
}

async function sendOrderTemplate(
  ctx: SendContext,
  phone: string,
  name: string,
  language: string,
  params: string[]
) {
  const wamid = await graphPost(ctx, {
    to: phone,
    type: "template",
    template: {
      name,
      language: { code: language || "en" },
      components: params.length
        ? [{ type: "body", parameters: params.map((p) => ({ type: "text", text: String(p || "-") })) }]
        : [],
    },
  });
  await logOutgoing(ctx, phone, `[Template: ${name}] ${params.join(" · ")}`, wamid, {
    messageType: "template",
    templateName: name,
    templateLanguage: language,
  });
  return wamid;
}

/** True when the customer messaged within the last 24 hours (free-form messages allowed). */
export async function insideServiceWindow(userId: string, phone: string) {
  const last: any = await Message.findOne({ userId, phone, direction: "in" })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  return !!last && Date.now() - new Date(last.createdAt).getTime() < 24 * 3600e3 - 5 * 60e3;
}

/** WhatsApp credentials for the number the order came in on. */
export async function contextForOrder(order: any): Promise<SendContext> {
  const user: any = await User.findById(order.userId).lean();
  const { phoneNumberId, token } = resolveWhatsAppCredentials(user, order.whatsappPhoneNumberId || undefined);
  return { userId: String(order.userId), phoneNumberId, token };
}

/* ---------------------------------------------------------------- summary */

export function describeOrder(order: any): string {
  const items = order?.product_items || [];
  const count = items.reduce((sum: number, i: any) => sum + Number(i.quantity || 0), 0);
  const total = items.reduce(
    (sum: number, i: any) => sum + Number(i.item_price || 0) * Number(i.quantity || 0),
    0
  );
  const currency = items[0]?.currency || "";
  return `🛒 Order: ${count} item${count === 1 ? "" : "s"}${total ? ` · ${currency} ${total}` : ""}${
    order?.text ? ` — ${order.text}` : ""
  }`;
}

function itemLines(order: any) {
  return order.items
    .map((i: any) => `• ${i.quantity} × ${i.name} — ${formatMoney(i.itemPrice * i.quantity, i.currency)}`)
    .join("\n");
}

/* ---------------------------------------------------------------- stock */

function productStock(product: any): number {
  return Math.max(0, Number(product?.inventoryQuantity ?? product?.quantity ?? 0));
}

async function checkStock(items: any[]) {
  const ids = items.map((i) => i.productId).filter((id) => mongoose.Types.ObjectId.isValid(id));
  const products: any[] = ids.length
    ? await Product.find({ _id: { $in: ids } }).select("name inventoryQuantity quantity trackInventory status").lean()
    : [];
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const issues: any[] = [];
  for (const item of items) {
    const p = byId.get(item.productId);
    if (!p) continue;
    if (p.status === "INACTIVE") {
      issues.push({ productId: item.productId, name: p.name, requested: item.quantity, available: 0 });
    } else if (p.trackInventory !== false && productStock(p) < item.quantity) {
      issues.push({ productId: item.productId, name: p.name, requested: item.quantity, available: productStock(p) });
    }
  }
  return issues;
}

async function applyStock(order: any, direction: -1 | 1) {
  const changed: string[] = [];
  for (const item of order.items) {
    if (!mongoose.Types.ObjectId.isValid(item.productId)) continue;
    const product: any = await Product.findById(item.productId).select("trackInventory").lean();
    if (!product || product.trackInventory === false) continue;
    const delta = direction * Number(item.quantity || 0);
    await Product.updateOne({ _id: item.productId }, { $inc: { inventoryQuantity: delta, quantity: delta } });
    // Never leave negative stock behind.
    await Product.updateOne({ _id: item.productId, inventoryQuantity: { $lt: 0 } }, { $set: { inventoryQuantity: 0 } });
    await Product.updateOne({ _id: item.productId, quantity: { $lt: 0 } }, { $set: { quantity: 0 } });
    changed.push(item.productId);
  }
  // Update stock / availability in the WhatsApp catalogue.
  const sync = await pushProductsToMeta(String(order.userId), changed).catch((e: any) => ({ errors: [e?.message] }));
  if (sync.errors?.length) {
    await Order.updateOne({ _id: order._id }, { $push: { events: event("error", `Catalogue stock not updated in WhatsApp: ${sync.errors[0]}`) } });
  }
}

/* ---------------------------------------------------------------- creation */

export async function saveWhatsAppOrder(
  msg: any,
  userId: string,
  phoneNumberId: string | null,
  customerName = ""
) {
  if (msg?.type !== "order" || !msg.order) return null;

  const exists = await Order.findOne({ whatsappMessageId: msg.id }).lean();
  if (exists) return null; // duplicate webhook delivery: already handled

  const rawItems: any[] = msg.order.product_items || [];
  const ids = rawItems
    .map((i) => String(i.product_retailer_id || ""))
    .filter((id) => mongoose.Types.ObjectId.isValid(id));
  const products: any[] = ids.length ? await Product.find({ _id: { $in: ids } }).select("name").lean() : [];
  const names = new Map(products.map((p) => [String(p._id), p.name]));

  const items = rawItems.map((i) => ({
    productId: String(i.product_retailer_id || ""),
    name: names.get(String(i.product_retailer_id)) || String(i.product_retailer_id || ""),
    quantity: Number(i.quantity || 1),
    itemPrice: Number(i.item_price || 0),
    currency: String(i.currency || "INR"),
  }));
  const total = Math.round(items.reduce((sum, i) => sum + i.itemPrice * i.quantity, 0) * 100) / 100;

  const settings = await getCommerceSettings(userId);
  const stockIssues = await checkStock(items);

  try {
    return await Order.create({
      userId,
      orderNumber: await nextOrderNumber(userId),
      phone: String(msg.from || ""),
      customerName,
      whatsappMessageId: msg.id,
      whatsappPhoneNumberId: phoneNumberId,
      catalogId: msg.order.catalog_id || null,
      note: msg.order.text || "",
      items,
      total,
      currency: items[0]?.currency || "INR",
      checkoutStep: settings.askAddress ? "ADDRESS" : "PAYMENT",
      stockIssues,
      events: [
        event("created", `Order placed from WhatsApp cart · ${items.length} product(s) · ${formatMoney(total, items[0]?.currency)}`, "customer"),
        ...(stockIssues.length
          ? [event("stock", `Not enough stock: ${stockIssues.map((s) => `${s.name} (${s.available} left, ${s.requested} ordered)`).join(", ")}`)]
          : []),
      ],
    });
  } catch (error: any) {
    if (error?.code === 11000) return null;
    throw error;
  }
}

/** Replies right after a cart order arrives. */
export async function onOrderReceived(order: any, ctx: SendContext) {
  const settings = await getCommerceSettings(String(order.userId));
  const lines: string[] = [];

  if (settings.autoReplyOnOrder) {
    lines.push(
      `🛒 Thank you${order.customerName ? `, ${order.customerName}` : ""}! We've received your order *#${order.orderNumber}*.`,
      "",
      itemLines(order),
      `*Total: ${formatMoney(order.total, order.currency)}*`
    );
    if (order.stockIssues?.length) {
      lines.push(
        "",
        `⚠️ Some items are low on stock: ${order.stockIssues.map((s: any) => s.name).join(", ")}. We'll confirm availability shortly.`
      );
    }
  }

  try {
    if (order.checkoutStep === "ADDRESS") {
      lines.push(
        "",
        "📍 Please reply with your *full delivery address* (name, house/flat, street, city, PIN code)."
      );
      await sendOrderText(ctx, order.phone, lines.join("\n").trim());
      await Order.updateOne({ _id: order._id }, { $push: { events: event("message", "Sent order confirmation and asked for the delivery address") } });
    } else {
      if (lines.length) await sendOrderText(ctx, order.phone, lines.join("\n").trim());
      await askPayment(order, ctx);
    }
  } catch (error: any) {
    await Order.updateOne(
      { _id: order._id },
      { $push: { events: event("error", `Could not message the customer: ${error.message}`) } }
    );
  }
}

/* ---------------------------------------------------------------- checkout */

async function askPayment(order: any, ctx: SendContext) {
  const settings = await getCommerceSettings(String(order.userId), true);
  const online = settings.onlineEnabled && settings.razorpayKeyId && settings.razorpayKeySecret;
  const cod = settings.codEnabled || !online;

  if (online && cod) {
    await sendOrderButtons(
      ctx,
      order.phone,
      `💳 How would you like to pay for order #${order.orderNumber} (${formatMoney(order.total, order.currency)})?`,
      [
        { id: `ORDER_COD:${order._id}`, title: "Cash on delivery" },
        { id: `ORDER_PAY:${order._id}`, title: "Pay online" },
      ]
    );
    await Order.updateOne(
      { _id: order._id },
      { $set: { checkoutStep: "PAYMENT" }, $push: { events: event("message", "Asked the customer to choose a payment method") } }
    );
  } else {
    await choosePayment(String(order._id), online ? "ONLINE" : "COD", ctx);
  }
}

export async function choosePayment(orderId: string, method: "COD" | "ONLINE", ctx: SendContext) {
  const order: any = await Order.findById(orderId).lean();
  if (!order) return;

  if (method === "COD") {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: { paymentMethod: "COD", paymentStatus: "UNPAID", checkoutStep: "DONE" },
        $push: { events: event("payment", "Customer chose cash on delivery", "customer") },
      }
    );
    await sendOrderText(
      ctx,
      order.phone,
      `✅ Order *#${order.orderNumber}* is placed with *Cash on Delivery* (${formatMoney(order.total, order.currency)}). We'll message you when it's confirmed.`
    );
    return;
  }

  const url = await createPaymentLink(order);
  await sendOrderText(
    ctx,
    order.phone,
    `💳 Pay ${formatMoney(order.total, order.currency)} for order *#${order.orderNumber}* securely here:\n${url}\n\nWe'll confirm as soon as the payment is received.`
  );
  await Order.updateOne(
    { _id: order._id },
    { $set: { checkoutStep: "DONE" }, $push: { events: event("payment", "Sent Razorpay payment link", "customer") } }
  );
}

/**
 * Handle a customer message that belongs to an open checkout (address reply,
 * payment button). Returns true when the message was consumed, so workflows /
 * the AI agent don't also answer it.
 */
export async function handleCheckoutReply(msg: any, num: any): Promise<boolean> {
  const userId = String(num.userId);
  const phone = String(msg.from || "");
  const ctx: SendContext = { userId, phoneNumberId: num.phoneNumberId, token: num.accessToken };

  // Payment buttons
  const buttonId: string =
    msg.type === "interactive" ? msg.interactive?.button_reply?.id || "" : msg.type === "button" ? msg.button?.payload || "" : "";
  const buttonMatch = buttonId.match(/^ORDER_(COD|PAY):([a-f\d]{24})$/i);
  if (buttonMatch) {
    const order: any = await Order.findOne({ _id: buttonMatch[2], userId, phone }).lean();
    if (!order) return true;
    if (order.paymentStatus === "PAID" || order.status === "CANCELLED") {
      await sendOrderText(ctx, phone, `Order #${order.orderNumber} is already ${order.paymentStatus === "PAID" ? "paid" : "cancelled"}.`);
      return true;
    }
    try {
      await choosePayment(String(order._id), buttonMatch[1].toUpperCase() === "COD" ? "COD" : "ONLINE", ctx);
    } catch (error: any) {
      await Order.updateOne({ _id: order._id }, { $push: { events: event("error", error.message) } });
      await sendOrderText(ctx, phone, "Sorry, we couldn't create the payment link right now. Our team will contact you shortly.").catch(() => {});
    }
    return true;
  }

  if (msg.type !== "text") return false;
  const text = String(msg.text?.body || "").trim();
  if (!text) return false;

  const open: any = await Order.findOne({
    userId,
    phone,
    checkoutStep: { $in: ["ADDRESS", "PAYMENT"] },
    status: { $ne: "CANCELLED" },
    createdAt: { $gte: new Date(Date.now() - 48 * 3600e3) },
  })
    .sort({ createdAt: -1 })
    .lean();
  if (!open) return false;

  if (open.checkoutStep === "ADDRESS") {
    // Too short to be an address: ask once more, then accept whatever comes next.
    if (text.length < 15 && (open.addressAttempts || 0) < 1) {
      await Order.updateOne({ _id: open._id }, { $inc: { addressAttempts: 1 } });
      await sendOrderText(
        ctx,
        phone,
        `📍 To deliver order #${open.orderNumber} we need your full address: name, house/flat, street, city and PIN code.`
      );
      return true;
    }
    await Order.updateOne(
      { _id: open._id },
      { $set: { address: text.slice(0, 1000) }, $push: { events: event("address", "Customer sent the delivery address", "customer") } }
    );
    await sendOrderText(ctx, phone, `📍 Thanks! Address saved for order #${open.orderNumber}.`);
    await askPayment({ ...open, address: text }, ctx);
    return true;
  }

  // PAYMENT step: accept typed answers too.
  const lower = text.toLowerCase();
  if (/\b(cod|cash)\b/.test(lower)) {
    await choosePayment(String(open._id), "COD", ctx);
    return true;
  }
  if (/\b(online|pay|upi|card)\b/.test(lower)) {
    try {
      await choosePayment(String(open._id), "ONLINE", ctx);
    } catch (error: any) {
      await Order.updateOne({ _id: open._id }, { $push: { events: event("error", error.message) } });
    }
    return true;
  }
  return false;
}

/* ---------------------------------------------------------------- Razorpay */

function razorpayAuth(settings: any) {
  return "Basic " + Buffer.from(`${settings.razorpayKeyId}:${settings.razorpayKeySecret}`).toString("base64");
}

export async function createPaymentLink(order: any): Promise<string> {
  const settings = await getCommerceSettings(String(order.userId), true);
  if (!settings.razorpayKeyId || !settings.razorpayKeySecret) {
    throw new Error("Razorpay is not configured in Order settings.");
  }
  if (order.paymentStatus === "PAID") throw new Error("This order is already paid.");

  const attempt = (order.events || []).filter((e: any) => e.type === "payment" && /link/i.test(e.text)).length;
  const res = await fetch("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    headers: { Authorization: razorpayAuth(settings), "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: Math.round(Number(order.total) * 100),
      currency: order.currency || "INR",
      description: `Order #${order.orderNumber}`,
      reference_id: `${order.orderNumber}-${attempt + 1}`.slice(0, 40),
      customer: { contact: `+${order.phone}`, ...(order.customerName ? { name: order.customerName } : {}) },
      notify: { sms: false, email: false },
      reminder_enable: true,
      notes: { orderId: String(order._id), userId: String(order.userId), orderNumber: order.orderNumber },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.short_url) {
    throw new Error(`Razorpay: ${data?.error?.description || `could not create payment link (HTTP ${res.status})`}`);
  }

  await Order.updateOne(
    { _id: order._id },
    {
      $set: {
        paymentMethod: "ONLINE",
        paymentStatus: "PENDING",
        paymentLinkId: data.id,
        paymentLinkUrl: data.short_url,
      },
      $push: { events: event("payment", `Payment link created: ${data.short_url}`) },
    }
  );
  return data.short_url as string;
}

/** Ask Razorpay whether the order's payment link has been paid. */
export async function refreshPaymentStatus(order: any) {
  if (!order.paymentLinkId) throw new Error("This order has no payment link.");
  const settings = await getCommerceSettings(String(order.userId), true);
  const res = await fetch(`https://api.razorpay.com/v1/payment_links/${order.paymentLinkId}`, {
    headers: { Authorization: razorpayAuth(settings) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay: ${data?.error?.description || `HTTP ${res.status}`}`);
  if (data.status === "paid") {
    await markOrderPaid(String(order._id), data.payments?.[0]?.payment_id || null, "system");
    return "PAID";
  }
  return String(data.status || "unknown").toUpperCase();
}

export async function markOrderPaid(orderId: string, paymentId: string | null, by = "system", notify = true) {
  const order: any = await Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: { $ne: "PAID" } },
    {
      $set: { paymentStatus: "PAID", paymentId, paidAt: new Date(), checkoutStep: "DONE" },
      $push: { events: event("payment", paymentId ? `Payment received (${paymentId})` : "Marked as paid", by) },
    },
    { new: true }
  ).lean();
  if (!order) return order;
  if (!notify) {
    await orderPoints(order);
    return order;
  }

  try {
    const ctx = await contextForOrder(order);
    if (await insideServiceWindow(String(order.userId), order.phone)) {
      await sendOrderText(ctx, order.phone, `✅ Payment of ${formatMoney(order.total, order.currency)} received for order *#${order.orderNumber}*. Thank you!`);
    }
  } catch (error: any) {
    await Order.updateOne({ _id: orderId }, { $push: { events: event("error", `Payment message failed: ${error.message}`) } });
  }
  await orderPoints(order);
  return order;
}

/** Loyalty points for a paid order, and the sale for Meta. Once, also when it is paid online and delivered later. */
async function orderPoints(order: any) {
  await trackOrder(order);
  const from = await contextForOrder(order).catch(() => ({ userId: String(order.userId), phoneNumberId: "", token: "" }));
  await pointsForPayment({ from, phone: order.phone, name: order.customerName, amount: Number(order.total), kind: "order", id: order._id, label: `Order #${order.orderNumber}` });
}

/* ---------------------------------------------------------------- status */

const STATUS_TEXT: Record<string, (o: any) => string> = {
  CONFIRMED: (o) => `✅ Your order *#${o.orderNumber}* is confirmed. We'll let you know when it ships.`,
  SHIPPED: (o) =>
    `🚚 Your order *#${o.orderNumber}* has been shipped!${
      o.trackingUrl || o.trackingNumber ? `\nTrack it: ${o.trackingUrl || o.trackingNumber}` : ""
    }`,
  DELIVERED: (o) => `📦 Your order *#${o.orderNumber}* has been delivered. Thank you for shopping with us!`,
  CANCELLED: (o) => `❌ Your order *#${o.orderNumber}* has been cancelled. Reply here if you have any questions.`,
};

const ORDER_FLOW: OrderStatus[] = ["NEW", "CONFIRMED", "SHIPPED", "DELIVERED"];

export async function notifyStatus(order: any): Promise<{ notified: boolean; via?: string; error?: string }> {
  const builder = STATUS_TEXT[order.status];
  if (!builder) return { notified: false };
  const ctx = await contextForOrder(order);

  try {
    if (await insideServiceWindow(String(order.userId), order.phone)) {
      await sendOrderText(ctx, order.phone, builder(order));
      await chargeNormalMessage(ctx.userId, order.phone, "Order Update Message Charge", { from: "orders", orderNumber: order.orderNumber });
      return { notified: true, via: "chat" };
    }
    const settings = await getCommerceSettings(String(order.userId));
    const template = settings.statusTemplates?.[order.status];
    if (!template) {
      return {
        notified: false,
        error: "Customer is outside the 24-hour window and no status template is set up (Order settings → Create templates).",
      };
    }
    const params = [order.customerName || "there", `#${order.orderNumber}`];
    if (order.status === "SHIPPED") params.push(order.trackingUrl || order.trackingNumber || "We'll share tracking soon");
    const language = settings.templateLanguage || "en";
    // The template price of the customer's country, like every other template
    const saved: any = await Template.findOne({ userId: order.userId, name: template }).sort({ updatedAt: -1 }).select("category").lean();
    const category = String(saved?.category || "UTILITY").toUpperCase();
    const cost = await hasSufficientBalanceForCategory(ctx.userId, category, order.phone);
    if (!cost.sufficient) return { notified: false, error: "The balance is too low for this message. Please add balance, then send the update again." };
    const wamid = await sendOrderTemplate(ctx, order.phone, template, language, params);
    if (cost.price > 0) {
      await deductBalance(ctx.userId, cost.price);
      const owner: any = await User.findById(ctx.userId).select("parentTenantId").lean();
      const payer: any = owner?.parentTenantId ? await User.findOne({ tenantId: owner.parentTenantId }).select("_id").lean() : null;
      await Transaction.create({
        userId: payer?._id || ctx.userId, type: "campaign", amount: cost.price, status: "success",
        description: `Order update: #${order.orderNumber} ${String(order.status).toLowerCase()}`,
        metadata: { phone: order.phone, templateName: template, category, wamid, source: "orders" },
      }).catch((e: any) => console.warn("[orders] transaction:", e?.message));
    }
    return { notified: true, via: "template" };
  } catch (error: any) {
    return { notified: false, error: error.message };
  }
}

export async function changeOrderStatus(
  orderId: string,
  userId: string,
  status: OrderStatus,
  options: { trackingNumber?: string; trackingUrl?: string; notify?: boolean; force?: boolean; by?: string } = {}
) {
  const order: any = await Order.findOne({ _id: orderId, userId }).lean();
  if (!order) throw Object.assign(new Error("Order not found."), { status: 404 });
  if (order.status === status && options.trackingNumber === undefined && options.trackingUrl === undefined) {
    return { order, notified: false };
  }
  if (order.status === "CANCELLED" && status !== "CANCELLED") {
    throw Object.assign(new Error("Cancelled orders can't be reopened."), { status: 400 });
  }

  const set: any = { status };
  if (options.trackingNumber !== undefined) set.trackingNumber = options.trackingNumber.trim();
  if (options.trackingUrl !== undefined) set.trackingUrl = options.trackingUrl.trim();
  const events = [event("status", `Status changed: ${order.status} → ${status}`, options.by || "system")];

  // Stock: reduce when the order is first confirmed (or skipped straight to shipped/delivered).
  const fulfilling = ORDER_FLOW.indexOf(status) >= 1;
  if (fulfilling && !order.stockApplied) {
    const issues = await checkStock(order.items);
    if (issues.length && !options.force) {
      const settings = await getCommerceSettings(userId);
      if (settings.blockOutOfStock) {
        throw Object.assign(
          new Error(`Not enough stock: ${issues.map((i) => `${i.name} (${i.available} left, ${i.requested} ordered)`).join(", ")}.`),
          { status: 409, stockIssues: issues }
        );
      }
    }
    await applyStock(order, -1);
    set.stockApplied = true;
    set.stockIssues = issues;
    events.push(event("stock", "Stock reduced for ordered items"));
  }
  if (status === "CANCELLED" && order.stockApplied) {
    await applyStock(order, 1);
    set.stockApplied = false;
    events.push(event("stock", "Stock restored after cancellation"));
  }

  const updated: any = await Order.findOneAndUpdate(
    { _id: orderId, userId },
    { $set: set, $push: { events: { $each: events } } },
    { new: true }
  ).lean();

  // Cash on delivery is paid at the door
  if (status === "DELIVERED" && order.status !== "DELIVERED" && updated.paymentMethod === "COD") await orderPoints(updated);
  if (status === "CANCELLED") await takeBackForOrder(order._id, `Order #${order.orderNumber} cancelled`);

  let result: { notified: boolean; via?: string; error?: string } = { notified: false };
  if (options.notify !== false && status !== order.status) {
    result = await notifyStatus(updated);
    await Order.updateOne(
      { _id: orderId },
      {
        $push: {
          events: result.notified
            ? event("message", `Customer notified (${result.via === "template" ? "template" : "chat"})`)
            : event("error", `Customer not notified: ${result.error || "unknown error"}`),
        },
      }
    );
  }

  return { order: await Order.findById(orderId).lean(), notified: result.notified, notifyError: result.error || null };
}

/* ---------------------------------------------------------------- templates */

export const STATUS_TEMPLATE_DEFS: Record<string, { name: string; text: string; examples: string[] }> = {
  CONFIRMED: {
    name: "ac_order_confirmed",
    text: "Hi {{1}}, your order {{2}} has been confirmed. We will notify you when it ships.",
    examples: ["Priya", "#AC-1001"],
  },
  SHIPPED: {
    name: "ac_order_shipped",
    // Meta rejects templates that start or end with a variable, so {{3}} sits mid-sentence.
    text: "Hi {{1}}, your order {{2}} has been shipped. Track your delivery here: {{3}} . Thank you for shopping with us.",
    examples: ["Priya", "#AC-1001", "https://track.example.com/AB123"],
  },
  DELIVERED: {
    name: "ac_order_delivered",
    text: "Hi {{1}}, your order {{2}} has been delivered. Thank you for shopping with us.",
    examples: ["Priya", "#AC-1001"],
  },
  CANCELLED: {
    name: "ac_order_cancelled",
    text: "Hi {{1}}, your order {{2}} has been cancelled. Reply to this message if you have any questions.",
    examples: ["Priya", "#AC-1001"],
  },
};

/** Submit the four order-status UTILITY templates to Meta and remember their names. */
export async function createStatusTemplates(userId: string, language = "en") {
  const user: any = await User.findById(userId).lean();
  const { token, wabaId } = resolveWhatsAppCredentials(user);
  if (!token || !wabaId) throw new Error("WhatsApp credentials are not configured.");

  const results: { status: string; name: string; ok: boolean; message: string }[] = [];
  const saved: Record<string, string> = {};

  for (const [status, def] of Object.entries(STATUS_TEMPLATE_DEFS)) {
    const res = await fetch(`https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${wabaId}/message_templates`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: def.name,
        language,
        category: "UTILITY",
        components: [{ type: "BODY", text: def.text, example: { body_text: [def.examples] } }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    const already = /already exists|duplicate/i.test(String(data?.error?.error_user_msg || data?.error?.message || ""));
    const ok = (res.ok && !!data?.id) || already;
    if (ok) saved[status] = def.name;
    results.push({
      status,
      name: def.name,
      ok,
      message: ok
        ? already
          ? "Already exists"
          : `Submitted (${String(data.status || "PENDING").toLowerCase()})`
        : data?.error?.error_user_msg || data?.error?.message || `HTTP ${res.status}`,
    });
  }

  const set: any = { templateLanguage: language };
  for (const [status, name] of Object.entries(saved)) set[`statusTemplates.${status}`] = name;
  await CommerceSettings.updateOne({ userId }, { $set: set }, { upsert: true });
  return results;
}
