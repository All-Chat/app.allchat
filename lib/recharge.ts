/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * "Add balance" in Settings → Billing. The money goes to AllChat's own Razorpay (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET),
 * not to the Razorpay a customer connects for their shop.
 *
 * The browser is never believed: the wallet is only filled after Razorpay itself says the order is paid, and never
 * twice for one order. If the browser closes after paying, a worker asks Razorpay and adds the balance.
 */
import { createHmac, timingSafeEqual } from "crypto";
import RechargeOrder from "@/models/RechargeOrder";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { logActivity } from "@/lib/activity";
import { billingProfile, makeBill, makeMissingBills } from "@/lib/bills";

/** When the admin set nothing for the account */
export const MIN_RECHARGE = 100;
export const MAX_RECHARGE = 200_000;
const GIVE_UP_MS = 3 * 24 * 3600_000;

export type RechargeAccess = "show" | "disable" | "hide";
export const RECHARGE_ACCESS: RechargeAccess[] = ["show", "disable", "hide"];

const keys = () => ({ id: process.env.RAZORPAY_KEY_ID || "", secret: process.env.RAZORPAY_KEY_SECRET || "" });
export const rechargeReady = () => !!(keys().id && keys().secret);
export type Buyer = { name: string; gstin: string; state: string; address: string };

/**
 * What the admin chose for this account. When nothing was chosen, a reseller's customer doesn't see it: that money
 * would go to AllChat instead of the reseller.
 */
export function chosenAccess(user: any): RechargeAccess {
  return RECHARGE_ACCESS.includes(user?.rechargeAccess) ? user.rechargeAccess : user?.resellerId ? "hide" : "show";
}
/** What the account sees. Sub-users use the main account's wallet, so only the main account can fill it. */
export const accessOf = (user: any): RechargeAccess => (!rechargeReady() || user?.parentTenantId ? "hide" : chosenAccess(user));

/** The least this account may add at once, set by the AllChat admin (1 = any amount). */
export const minOf = (user: any) => (Number(user?.minRecharge) >= 1 ? Math.min(MAX_RECHARGE, Math.round(Number(user.minRecharge))) : MIN_RECHARGE);

const round2 = (n: number) => Math.round(n * 100) / 100;
/** GST comes on top: ₹500 balance costs ₹590 at 18%. The percent is set in Admin Panel → Bills. */
export function priceOf(amount: number, percent: number) {
  const gst = round2((amount * percent) / 100);
  return { amount, gst, gstPercent: percent, total: round2(amount + gst) };
}

async function razorpay(path: string, body?: unknown): Promise<any> {
  const { id, secret } = keys();
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const d: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error?.description || `Razorpay error ${res.status}`);
  return d;
}

export async function startRecharge(user: any, amount: number, buyer: Buyer) {
  const price = priceOf(amount, (await billingProfile()).gstPercent);
  const order = await razorpay("/orders", {
    amount: Math.round(price.total * 100),
    currency: "INR",
    receipt: `bal_${Date.now()}`,
    payment_capture: 1,
    notes: { purpose: "allchat_balance", userId: String(user._id), balance: String(price.amount), gst: String(price.gst) },
  });
  await RechargeOrder.create({ userId: String(user._id), orderId: order.id, ...price, buyer, nextCheckAt: new Date(Date.now() + 2 * 60_000) });
  return { orderId: String(order.id), keyId: keys().id, paise: Number(order.amount), ...price };
}

/** Razorpay signs a finished payment with our secret. */
export function signatureOk(orderId: string, paymentId: string, signature: string) {
  const right = createHmac("sha256", keys().secret).update(`${orderId}|${paymentId}`).digest("hex");
  return /^[a-f\d]{64}$/i.test(signature) && timingSafeEqual(Buffer.from(right, "hex"), Buffer.from(signature, "hex"));
}

/** Asks Razorpay about the order and fills the wallet when it is paid. Safe to call many times. */
export async function settleRecharge(orderId: string): Promise<"paid" | "waiting"> {
  const doc: any = await RechargeOrder.findOne({ orderId }).lean();
  if (!doc) throw new Error("Payment not found");
  if (doc.status === "paid") return "paid";
  const paise = Math.round(doc.total * 100);

  const list: any[] = (await razorpay(`/orders/${orderId}/payments`)).items || [];
  const good = (p: any, status: string) => p.status === status && Number(p.amount) === paise && p.currency === "INR";
  let payment = list.find((p) => good(p, "captured"));
  if (!payment) {
    // Held but not taken yet: take it, or the bank gives it back after some days
    const held = list.find((p) => good(p, "authorized"));
    if (held) {
      const done = await razorpay(`/payments/${held.id}/capture`, { amount: paise, currency: "INR" });
      if (good(done, "captured")) payment = done;
    }
  }
  if (!payment) return "waiting";

  // The order id is remembered on the account in the same step, so it can never be added twice
  const added = await User.findOneAndUpdate(
    { _id: doc.userId, rechargeOrders: { $ne: orderId } },
    { $inc: { balance: doc.amount, totalRecharged: doc.amount }, $push: { rechargeOrders: { $each: [orderId], $slice: -200 } } },
    { returnDocument: "after" },
  )
    .select("balance name")
    .lean<any>();
  if (!added && !(await User.exists({ _id: doc.userId }))) {
    console.error(`[recharge] ${orderId} is paid but its account no longer exists`);
    await RechargeOrder.updateOne({ orderId }, { $set: { status: "closed", paymentId: payment.id } });
    return "waiting";
  }
  await Transaction.updateOne(
    { "metadata.orderId": orderId, type: "recharge" },
    {
      $setOnInsert: {
        userId: doc.userId, type: "recharge", amount: doc.amount, status: "success", createdAt: new Date(),
        description: "Balance added online",
        metadata: { method: "razorpay", orderId, paymentId: payment.id, gst: doc.gst, paid: doc.total, ...(added ? { newBalance: added.balance } : {}) },
      },
    },
    { upsert: true },
  );
  await RechargeOrder.updateOne({ orderId }, { $set: { status: "paid", paymentId: payment.id, paidAt: new Date() } });
  if (added) logActivity({ userId: doc.userId, type: "recharge", status: "success", actorName: added.name, message: `Added ₹${doc.amount} online with Razorpay` });
  // The bill. A problem here never touches the payment: a worker tries again.
  await makeBill(orderId).catch((e) => console.error("[recharge] bill:", e?.message));
  return "paid";
}

/** Payments whose answer never reached us (the browser was closed). Asked less and less often, for 3 days. */
export async function checkOpenRecharges(): Promise<number> {
  await makeMissingBills().catch((e) => console.error("[recharge] bills:", e?.message));
  if (!rechargeReady()) return 0;
  const due: any[] = await RechargeOrder.find({ status: "created", nextCheckAt: { $lte: new Date() } }).sort({ nextCheckAt: 1 }).limit(30).lean();
  for (const d of due) {
    const age = Date.now() - new Date(d.createdAt).getTime();
    let paid = false;
    try {
      paid = (await settleRecharge(d.orderId)) === "paid";
    } catch (e: any) {
      console.error("[recharge] check failed:", e?.message);
    }
    if (paid) continue;
    const set = age > GIVE_UP_MS ? { status: "closed" } : { nextCheckAt: new Date(Date.now() + Math.min(3 * 3600_000, Math.max(2 * 60_000, age / 2))) };
    await RechargeOrder.updateOne({ orderId: d.orderId, status: "created" }, { $set: set });
  }
  return due.length;
}
