/* eslint-disable @typescript-eslint/no-explicit-any */
/** Razorpay payment links sent from Live Chat. The keys are the ones in E-commerce → Order settings. */
import ChatPayment from "@/models/ChatPayment";
import CommerceSettings from "@/models/CommerceSettings";
import { chatWindowEnd } from "@/lib/chat-window";
import { sendTextForUser } from "@/lib/integrations/server";
import { accessTokenFor } from "@/lib/number-token";
import { pointsForPayment } from "@/lib/loyalty";
import { formatMoney } from "@/lib/orders";

export const MAX_AMOUNT = 500_000;

/** Whose Razorpay is used: the account with the WhatsApp number, else the main account of the team. */
export async function razorpayFor(userIds: string[]): Promise<{ userId: string; keyId: string; secret: string } | null> {
  for (const userId of [...new Set(userIds.filter(Boolean))]) {
    const s: any = await CommerceSettings.findOne({ userId }).select("+razorpayKeySecret").lean();
    if (s?.razorpayKeyId && s.razorpayKeySecret) return { userId, keyId: s.razorpayKeyId, secret: s.razorpayKeySecret };
  }
  return null;
}

async function razorpay(keys: { keyId: string; secret: string }, path: string, method = "GET", body?: unknown) {
  const res = await fetch(`https://api.razorpay.com/v1/payment_links${path}`, {
    method,
    headers: { Authorization: "Basic " + Buffer.from(`${keys.keyId}:${keys.secret}`).toString("base64"), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay: ${data?.error?.description || `error ${res.status}`}`);
  return data;
}

export async function sendPaymentLink(o: {
  ownerId: string; teamOwnerId: string; phoneNumberId: string; phone: string; amount: number; note: string; name: string; by: { id: string; name: string; personId?: string }; quotationId?: string;
}) {
  const keys = await razorpayFor([o.ownerId, o.teamOwnerId]);
  if (!keys) throw new Error("Razorpay is not connected. Add your keys in E-commerce → Order settings.");
  if (!(await chatWindowEnd(o.phoneNumberId, o.phone))) throw new Error("The customer has not written in the last 24 hours, so WhatsApp won't allow a payment link now.");
  const doc: any = await ChatPayment.create({
    userId: o.ownerId, razorpayUserId: keys.userId, phoneNumberId: o.phoneNumberId, phone: o.phone,
    amount: o.amount, note: o.note, createdBy: o.by.id, createdByName: o.by.name, ...(o.quotationId ? { quotationId: o.quotationId } : {}),
  });
  let linkId = "";
  try {
    const link = await razorpay(keys, "", "POST", {
      amount: Math.round(o.amount * 100),
      currency: "INR",
      description: o.note || "Payment",
      reference_id: String(doc._id),
      customer: { contact: `+${o.phone}`, ...(o.name ? { name: o.name } : {}) },
      notify: { sms: false, email: false },
      reminder_enable: false,
      notes: { chatPaymentId: String(doc._id) },
    });
    if (!link.short_url) throw new Error("Razorpay did not give a link. Please try again.");
    linkId = link.id;
    // Saved before the message goes out, so a quick payment is never missed
    await ChatPayment.updateOne({ _id: doc._id }, { $set: { linkId, url: link.short_url } });
    await sendTextForUser({
      userId: o.ownerId, to: o.phone, phoneNumberId: o.phoneNumberId, source: "chat-payment", sentBy: o.by.personId || o.by.id,
      text: `${o.note ? `*${o.note}*\n` : ""}Amount: *${formatMoney(o.amount)}*\n\nPay safely here:\n${link.short_url}`,
    });
  } catch (e) {
    if (linkId) await razorpay(keys, `/${linkId}/cancel`, "POST").catch(() => {});
    await ChatPayment.deleteOne({ _id: doc._id });
    throw e;
  }
}

/** Marks a link paid once and thanks the customer. */
export async function markChatPaymentPaid(match: Record<string, unknown>, paymentId: string) {
  const p: any = await ChatPayment.findOneAndUpdate({ ...match, status: { $ne: "PAID" } }, { $set: { status: "PAID", paymentId, paidAt: new Date() } }, { returnDocument: "after" }).lean();
  if (!p) return null;
  if (p.quotationId) await (await import("@/lib/quotes")).quotePaid(p.quotationId).catch((e: any) => console.error("[quote] paid:", e?.message));
  try {
    if (await chatWindowEnd(p.phoneNumberId, p.phone))
      await sendTextForUser({ userId: p.userId, to: p.phone, phoneNumberId: p.phoneNumberId, source: "chat-payment", text: `✅ We received your payment of *${formatMoney(p.amount)}*${p.note ? ` for ${p.note}` : ""}. Thank you!` });
  } catch (e: any) {
    console.warn("[chat payment] thank-you not sent:", e?.message);
  }
  const from = { userId: String(p.userId), phoneNumberId: p.phoneNumberId, token: await accessTokenFor(p.userId, p.phoneNumberId) };
  await pointsForPayment({ from, phone: p.phone, amount: Number(p.amount), kind: "payment", id: p._id, label: p.note || "Payment link" });
  return p;
}

async function keysOf(p: any) {
  const keys = await razorpayFor([p.razorpayUserId]);
  if (!keys) throw new Error("Razorpay is not connected any more.");
  return keys;
}

/** Asks Razorpay if the link was paid. */
export async function refreshChatPayment(p: any): Promise<string> {
  const d = await razorpay(await keysOf(p), `/${p.linkId}`);
  if (d.status === "paid") {
    await markChatPaymentPaid({ _id: p._id }, d.payments?.[0]?.payment_id || "");
    return "PAID";
  }
  const status = d.status === "cancelled" ? "CANCELLED" : d.status === "expired" ? "EXPIRED" : "PENDING";
  await ChatPayment.updateOne({ _id: p._id, status: { $ne: "PAID" } }, { $set: { status } });
  return status;
}

export async function cancelChatPayment(p: any) {
  // It may have been paid a moment ago
  if ((await refreshChatPayment(p)) !== "PENDING") return;
  await razorpay(await keysOf(p), `/${p.linkId}/cancel`, "POST");
  await ChatPayment.updateOne({ _id: p._id, status: "PENDING" }, { $set: { status: "CANCELLED" } });
}
