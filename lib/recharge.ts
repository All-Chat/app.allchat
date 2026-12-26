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
import { givePlan, type PlanChoice } from "@/lib/plans";
import { TERM_NAME } from "@/lib/plan-features";
import { underReseller } from "@/lib/ask-whom";
import { discountOn } from "@/lib/coupon-math";
import { addSaved, takeCoupon, type UsedCoupon } from "@/lib/coupons";
import { englishOnly, gstinOk, stateName } from "@/lib/gst";
import { billingProfile, makeBill, makeMissingBills } from "@/lib/bills";

/** When the admin set nothing for the account */
export const MIN_RECHARGE = 100;
export const MAX_RECHARGE = 200_000;
const GIVE_UP_MS = 3 * 24 * 3600_000;

export type RechargeAccess = "show" | "disable" | "hide";
export const RECHARGE_ACCESS: RechargeAccess[] = ["show", "disable", "hide"];

export const keys = () => ({ id: process.env.RAZORPAY_KEY_ID || "", secret: process.env.RAZORPAY_KEY_SECRET || "" });
export const rechargeReady = () => !!(keys().id && keys().secret);
export type Buyer = { name: string; gstin: string; state: string; address: string };

/**
 * What the admin chose for this account. When nothing was chosen, resellers and their customers don't see it: customers
 * pay the reseller, and the reseller pays AllChat in advance.
 */
export function chosenAccess(user: any): RechargeAccess {
  return RECHARGE_ACCESS.includes(user?.rechargeAccess) ? user.rechargeAccess : underReseller(user) ? "hide" : "show";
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

export async function razorpay(path: string, body?: unknown): Promise<any> {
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

/** Checks who the bill is for. Returns the details, or what is wrong. */
export function readBuyer(raw: any): Buyer | string {
  const t = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const b = { name: t(raw?.name, 150), gstin: t(raw?.gstin, 15).toUpperCase(), state: t(raw?.state, 2), address: t(raw?.address, 300) };
  if (!b.name) return "Enter the name for the bill";
  if (!englishOnly(b.name) || !englishOnly(b.address)) return "Please write the name and address for the bill in English letters";
  if (b.gstin) {
    if (!gstinOk(b.gstin)) return "This GST number is not correct. Check it, or leave it empty.";
    b.state = b.gstin.slice(0, 2);
  }
  if (!stateName(b.state)) return "Choose your state";
  return b;
}
/** Who the bill was for last time, else from the business details of the account. */
export function lastBuyer(user: any): Buyer {
  if (user.billTo?.state) return user.billTo;
  const gstin = String(user.kyc?.gstin || "").toUpperCase();
  return { name: user.kyc?.businessName || user.name, gstin: gstinOk(gstin) ? gstin : "", state: gstinOk(gstin) ? gstin.slice(0, 2) : "", address: user.kyc?.address || "" };
}
/** For the Razorpay window. Without both of them it asks first, and hides the UPI code behind that question. */
export function payerOf(user: any, name: string): { name: string; email?: string; contact?: string } {
  const email = String(user?.loginEmail || user?.kyc?.contactEmail || "").trim();
  let phone = String(user?.kyc?.contactPhone || "").replace(/\D/g, "").replace(/^0+/, "");
  if (phone.length === 10) phone = `91${phone}`;
  return { name, ...(email.includes("@") ? { email } : {}), ...(phone.length >= 11 && phone.length <= 15 ? { contact: `+${phone}` } : {}) };
}
export const tooManyTries = async (userId: string) => (await RechargeOrder.countDocuments({ userId, createdAt: { $gt: new Date(Date.now() - 3600_000) } })) >= 20;

/** `choice` = a plan is bought; without it the amount is added to the balance. A coupon makes it cheaper, before GST. */
export async function startRecharge(user: any, full: number, buyer: Buyer, choice?: PlanChoice, coupon?: UsedCoupon | null) {
  const discount = discountOn(full, coupon);
  const price = priceOf(round2(full - discount), (await billingProfile()).gstPercent);
  const order = await razorpay("/orders", {
    amount: Math.round(price.total * 100),
    currency: "INR",
    receipt: `${choice ? "plan" : "bal"}_${Date.now()}`,
    payment_capture: 1,
    notes: { purpose: choice ? `allchat_plan_${choice.plan.id}_${choice.months}m` : "allchat_balance", userId: String(user._id), [choice ? "price" : "balance"]: String(full), gst: String(price.gst), ...(coupon ? { coupon: coupon.code, discount: String(discount) } : {}) },
  });
  const plan = choice && { id: choice.plan.id, name: choice.plan.name, def: choice.plan, months: choice.months, price: choice.price, value: choice.price + Math.round((choice.price * choice.extraDays) / (choice.months * 30.4)) - discount, credit: choice.credit, extraDays: choice.extraDays, creditFrom: choice.creditFrom, endedAt: null };
  await RechargeOrder.create({ userId: String(user._id), orderId: order.id, ...price, ...(coupon ? { discount, coupon } : {}), ...(plan ? { kind: "plan", plan } : {}), buyer, nextCheckAt: new Date(Date.now() + 2 * 60_000) });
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

  const closed = async () => {
    console.error(`[recharge] ${orderId} is paid but its account no longer exists`);
    await RechargeOrder.updateOne({ orderId }, { $set: { status: "closed", paymentId: payment.id } });
    return "waiting" as const;
  };
  // Opened two payments with a coupon that is for one time: the second one gets what was really paid for
  const granted = doc.coupon ? await takeCoupon(doc.coupon, doc.userId, orderId, doc.kind === "plan" ? doc.plan.name : "balance") : true;
  if (doc.coupon && granted) await addSaved(orderId, orderId, doc.discount);
  const wallet = round2(doc.amount + (granted ? doc.discount || 0 : 0));
  if (doc.coupon && !granted) await RechargeOrder.updateOne({ orderId }, { $set: { "coupon.lost": true } });
  if (doc.kind === "plan") {
    const name = await givePlan(doc, granted);
    if (name === null) return closed();
    const paid = await RechargeOrder.updateOne({ orderId, status: { $ne: "paid" } }, { $set: { status: "paid", paymentId: payment.id, paidAt: new Date() } });
    // Paid once by hand: an older auto-pay would take money again, or for another plan
    await (await import("@/lib/autopay")).stopAutoPay(doc.userId).catch((e) => console.error("[recharge] auto-pay:", e?.message));
    if (paid.modifiedCount) logActivity({ userId: doc.userId, type: "plan", status: "success", actorName: name, message: `Paid ₹${doc.total} online for the ${doc.plan.name} plan, ${TERM_NAME[doc.plan.months || 12]}` });
  } else {
    // The order id is remembered on the account in the same step, so it can never be added twice
    const added = await User.findOneAndUpdate(
      { _id: doc.userId, rechargeOrders: { $ne: orderId } },
      { $inc: { balance: wallet, totalRecharged: wallet }, $push: { rechargeOrders: { $each: [orderId], $slice: -200 } } },
      { returnDocument: "after" },
    )
      .select("balance name")
      .lean<any>();
    if (!added && !(await User.exists({ _id: doc.userId }))) {
      return closed();
    }
    await Transaction.updateOne(
      { "metadata.orderId": orderId, type: "recharge" },
      {
        $setOnInsert: {
          userId: doc.userId, type: "recharge", amount: wallet, status: "success", createdAt: new Date(),
          description: "Balance added online",
          metadata: { method: "razorpay", orderId, paymentId: payment.id, gst: doc.gst, paid: doc.total, ...(doc.coupon ? { coupon: doc.coupon.code, discount: granted ? doc.discount : 0 } : {}), ...(added ? { newBalance: added.balance } : {}) },
        },
      },
      { upsert: true },
    );
    await RechargeOrder.updateOne({ orderId }, { $set: { status: "paid", paymentId: payment.id, paidAt: new Date() } });
    if (added) logActivity({ userId: doc.userId, type: "recharge", status: "success", actorName: added.name, message: `Added ₹${wallet} online with Razorpay${doc.coupon && granted ? `, coupon ${doc.coupon.code}` : ""}` });
  }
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
