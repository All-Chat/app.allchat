/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Auto-pay for plans, with Razorpay Subscriptions.
 *  - A trial: the customer agrees with a card or UPI app now, and the first payment is taken when the trial ends.
 *  - Turning it on again for a running plan: nothing is paid now, the first payment is taken when the plan ends.
 *  - Buying or renewing: today's price is taken with the agreement, and the same plan again when it runs out.
 * The browser is never believed: Razorpay is asked what was paid. Every payment becomes one paid plan order with its GST
 * bill, known by its payment id, so nothing is given or billed twice. A worker looks again (checkAutoPays).
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";
import AutoPay from "@/models/AutoPay";
import BillingProfile from "@/models/BillingProfile";
import RechargeOrder from "@/models/RechargeOrder";
import User from "@/models/User";
import { logActivity } from "@/lib/activity";
import { billingProfile, makeBill } from "@/lib/bills";
import { discountOn } from "@/lib/coupon-math";
import { addSaved, giveBack, takeCoupon, type UsedCoupon } from "@/lib/coupons";
import { TERM_NAME, termPrice, TERMS, TRIAL_ID } from "@/lib/plan-features";
import { allPlans, givePlan, minMonthsOf, planAccessOf, type PlanChoice, signupRules } from "@/lib/plans";
import { type Buyer, keys, priceOf, razorpay } from "@/lib/recharge";

const DAY = 24 * 3600_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Above this the bank asks the customer to approve every payment, and UPI auto-pay is not possible (Reserve Bank rule) */
export const FREE_LIMIT = 15_000;
/** Banks can take the money some days late: the account keeps working for so long after the due date */
const GRACE = 3 * DAY;
/** An agreement nobody finished is stopped after this time: its dates would not fit any more */
const UNFINISHED = 3 * 3600_000;
/** Agreements run for 10 years at most */
const TIMES: Record<number, number> = { 3: 40, 6: 20, 12: 10 };
// Razorpay's guide also lists "quarterly", but its API refuses that word
const PERIOD: Record<number, { period: string; interval: number }> = { 3: { period: "monthly", interval: 3 }, 6: { period: "monthly", interval: 6 }, 12: { period: "yearly", interval: 1 } };
const GOOD = ["authenticated", "active", "pending", "halted", "completed"];

/** Razorpay needs a "plan" for every price; each is made once and then used again. */
async function razorpayPlan(name: string, months: number, paise: number): Promise<string> {
  const key = createHash("sha1").update(`${keys().id}|${name}|${months}|${paise}`).digest("hex").slice(0, 16);
  const saved: any = await BillingProfile.findById("allchat").select(`razorpayPlans.${key}`).lean();
  if (saved?.razorpayPlans?.[key]) return saved.razorpayPlans[key];
  const made = await razorpay("/plans", { ...PERIOD[months], item: { name: `AllChat ${name}, ${TERM_NAME[months]}`, amount: paise, currency: "INR", description: "Price with GST" } });
  await BillingProfile.updateOne({ _id: "allchat" }, { $set: { [`razorpayPlans.${key}`]: made.id } }, { upsert: true });
  return made.id;
}

/**
 * Does UPI auto-pay not work for it? UPI looks at today's amount and the regular one together, unless they are the same
 * payment. The page counts the same way (components/PlanCard.tsx).
 */
export async function autoPayBig(t: { price: number; pay: number; startsNow: boolean }, trial: boolean, coupon: UsedCoupon | null) {
  const off = coupon?.every ? discountOn(t.price, coupon) : 0, offToday = discountOn(t.pay, coupon);
  const later = (await autoPayPrice(round2(t.price - off))).total, today = (await autoPayPrice(round2(t.pay - offToday))).total;
  return (trial || (t.startsNow && off === offToday) ? later : later + today) > FREE_LIMIT;
}

/** What one payment of this plan costs, and if it can run without the bank asking every time. */
export async function autoPayPrice(price: number) {
  const p = priceOf(price, (await billingProfile())?.gstPercent ?? 18);
  return { ...p, free: p.total <= FREE_LIMIT };
}

export async function startAutoPay(user: any, choice: PlanChoice & { pay: number; until: Date; startsNow: boolean }, buyer: Buyer, trial: boolean, resume = false, coupon: UsedCoupon | null = null) {
  const off = coupon?.every ? discountOn(choice.price, coupon) : 0, offToday = trial || resume ? 0 : discountOn(choice.pay, coupon);
  // Today costs less than the later payments: then it goes on top of the agreement, and the regular payments start later
  const startsNow = choice.startsNow && offToday === off;
  const { price, gst, gstPercent, total } = await autoPayPrice(round2(choice.price - off)).then((p) => ({ ...p, price: p.amount }));
  const now = Date.now();
  const nextAt = trial ? new Date(now + (await signupRules()).days * DAY) : choice.until;
  const today = trial || resume ? null : priceOf(round2(choice.pay - offToday), gstPercent);
  const sub = await razorpay("/subscriptions", {
    plan_id: await razorpayPlan(choice.plan.name, choice.months, Math.round(total * 100)),
    total_count: TIMES[choice.months], quantity: 1, customer_notify: true,
    // A plan that starts today at its full price: Razorpay takes the first payment at once, so UPI works up to the limit.
    // Else the regular payments start later, and today's amount goes on top of the agreement.
    ...(startsNow && !trial && !resume ? {} : { start_at: Math.floor(nextAt.getTime() / 1000) }),
    ...(today && !startsNow ? { addons: [{ item: { name: `${choice.plan.name}, ${TERM_NAME[choice.months]}`, amount: Math.round(today.total * 100), currency: "INR" } }] } : {}),
    notes: { purpose: trial ? "allchat_trial" : resume ? "allchat_autopay_on" : "allchat_plan", userId: String(user._id), plan: choice.plan.id, months: String(choice.months), ...(coupon ? { coupon: coupon.code } : {}) },
  });
  await AutoPay.create({
    userId: String(user._id), subId: sub.id, trial, def: choice.plan, months: choice.months, price, gst, gstPercent, total, buyer, nextAt, coupon, discount: off,
    first: today && { amount: today.amount, gst: today.gst, total: today.total, price: choice.price, value: choice.price + Math.round((choice.price * choice.extraDays) / (choice.months * 30.4)) - offToday, credit: choice.credit, creditFrom: choice.creditFrom, extraDays: choice.extraDays, discount: offToday },
    nextCheckAt: new Date(now + 3 * 60_000),
  });
  return { subscriptionId: String(sub.id), keyId: keys().id, today: today?.total || 0, later: total, nextAt };
}

export type Resume = { planId: string; name: string; months: number; from: string; terms: { months: number; price: number; total: number }[] };
/**
 * What "Turn on auto-pay" offers a running plan that has none: the same plan again when it ends, at today's price. In a
 * trial it is the plan that was chosen for after it. null = nothing to turn on.
 */
export async function resumeOf(user: any): Promise<Resume | null> {
  const end = user?.planExpiry ? new Date(user.planExpiry).getTime() : 0;
  if (!user?.planId || user.trialWaiting || end < Date.now() + 10 * 60_000 || planAccessOf(user) !== "show") return null;
  const [rules, plans, last] = await Promise.all([signupRules(), allPlans(), AutoPay.findOne({ userId: String(user._id), status: "off" }).sort({ createdAt: -1 }).select("def.id months").lean() as any]);
  const plan = plans.find((p) => p.id === (user.planId === TRIAL_ID ? last?.def?.id : user.planId));
  if (!rules.autopay || !plan) return null;
  const lengths = TERMS.filter((m) => m >= minMonthsOf(user, rules));
  const had = (last?.def?.id === plan.id && last.months) || ({ "3mo": 3, "6mo": 6 } as Record<string, number>)[user.planDuration] || 12;
  const terms = await Promise.all(lengths.map(async (months) => ({ months, price: termPrice(plan, months), total: (await autoPayPrice(termPrice(plan, months))).total })));
  return { planId: plan.id, name: plan.name, months: (lengths as readonly number[]).includes(had) ? had : lengths[0], from: new Date(end).toISOString(), terms };
}

/** Razorpay signs a finished agreement with our secret. */
export function agreementOk(subId: string, paymentId: string, signature: string) {
  const right = createHmac("sha256", keys().secret).update(`${paymentId}|${subId}`).digest("hex");
  return /^[a-f\d]{64}$/i.test(signature) && timingSafeEqual(Buffer.from(right, "hex"), Buffer.from(signature, "hex"));
}

const setGrace = async (userId: string, graceUntil: Date | null) => {
  const u: any = await User.findByIdAndUpdate(userId, { $set: { graceUntil } }).select("tenantId isTenant").lean();
  if (u?.isTenant && u.tenantId) await User.updateMany({ parentTenantId: String(u.tenantId) }, { $set: { graceUntil } });
};

/** Turns one payment into a paid order, the plan and a bill. Safe to call again. */
async function book(a: any, pay: { id: string; at: Date }, today: boolean) {
  const f = today ? a.first : { amount: a.price, gst: a.gst, total: a.total, price: round2(a.price + (a.discount || 0)), value: a.price, credit: 0, creditFrom: [], extraDays: 0, discount: a.discount || 0 };
  const done: any = await RechargeOrder.findOne({ orderId: pay.id }).select("status").lean();
  if (done?.status === "paid") return;
  if (!done)
    await RechargeOrder.create({
      userId: a.userId, orderId: pay.id, paymentId: pay.id, kind: "plan", amount: f.amount, gst: f.gst, gstPercent: a.gstPercent, total: f.total, ...(a.coupon && f.discount ? { discount: f.discount, coupon: a.coupon } : {}), buyer: a.buyer, nextCheckAt: null,
      plan: { id: a.def.id, name: a.def.name, def: a.def, months: a.months, price: f.price, value: f.value, credit: f.credit, creditFrom: f.creditFrom, extraDays: f.extraDays, auto: !today, endedAt: null },
    }).catch((e: any) => {
      if (e?.code !== 11000) throw e; // made by another process at this moment
    });
  const name = await givePlan(await RechargeOrder.findOne({ orderId: pay.id }).lean());
  if (name === null) {
    console.error(`[autopay] ${pay.id} was paid but the account ${a.userId} no longer exists`);
    await RechargeOrder.updateOne({ orderId: pay.id }, { $set: { status: "closed" } });
    await AutoPay.updateOne({ subId: a.subId }, { $set: { stopWanted: true } });
    return;
  }
  const r = await RechargeOrder.updateOne({ orderId: pay.id, status: { $ne: "paid" } }, { $set: { status: "paid", paidAt: pay.at } });
  if (r.modifiedCount) logActivity({ userId: a.userId, type: "plan", status: "success", actorName: name, message: `${today ? "Paid" : "Auto-pay took"} ₹${f.total} for the ${a.def.name} plan, ${TERM_NAME[a.months]}` });
  if (a.coupon && f.discount) await addSaved(a.subId, pay.id, f.discount).catch((e) => console.error("[autopay] coupon:", e?.message));
  await makeBill(pay.id).catch((e) => console.error("[autopay] bill:", e?.message));
}

const tell = async (userId: string, key: string, title: string, text: string, level: "danger" | "warning" = "danger") =>
  (await import("@/lib/alerts")).addAlert([userId], { key, kind: "plan", level, title, text, link: "/settings#plan" }).catch((e) => console.error("[autopay] alert:", e?.message));

/** Asks Razorpay how this auto-pay is doing and books every payment that is not booked yet. */
export async function syncAutoPay(subId: string, paymentId = ""): Promise<"created" | "on" | "problem" | "off"> {
  let a: any = await AutoPay.findOne({ subId }).lean();
  if (!a) throw new Error("Auto-pay not found");
  const sub = await razorpay(`/subscriptions/${subId}`);
  const agreed = GOOD.includes(sub.status) || Number(sub.paid_count) > 0;

  // What was really paid: full amounts only, oldest first (the ₹5 check of a card or UPI app is not a payment for us)
  const amounts = new Set([Math.round(a.total * 100), ...(a.first ? [Math.round(a.first.total * 100)] : [])]);
  const paid = new Map<string, { id: string; at: Date; paise: number }>();
  for (const i of (await razorpay(`/invoices?subscription_id=${subId}&count=100`)).items || [])
    if (i.status === "paid" && i.payment_id && amounts.has(Number(i.amount_paid))) paid.set(i.payment_id, { id: i.payment_id, at: new Date((i.paid_at || i.created_at) * 1000), paise: Number(i.amount_paid) });
  if (a.first && paymentId && !paid.has(paymentId)) {
    // Right after paying, the invoice can be missing for a moment
    const p = await razorpay(`/payments/${paymentId}`).catch(() => null);
    if (p?.status === "captured" && p.currency === "INR" && Number(p.amount) === Math.round(a.first.total * 100)) paid.set(p.id, { id: p.id, at: new Date(p.created_at * 1000), paise: Number(p.amount) });
  }
  const list = [...paid.values()].sort((x, y) => x.at.getTime() - y.at.getTime());

  if (a.status === "created" && (a.first ? list.length > 0 : agreed)) {
    if (a.trial) await beginTrial(a);
    await takeCoupon(a.coupon, a.userId, subId, a.def.name).catch((e) => console.error("[autopay] coupon:", e?.message));
    await AutoPay.updateOne({ subId }, { $set: { status: "on" } });
    a = { ...a, status: "on" };
    // The new one replaces the old one, so the customer never pays for two plans
    for (const o of (await AutoPay.find({ userId: a.userId, subId: { $ne: subId }, status: { $ne: "off" } }).select("subId").lean()) as any[]) await stopOne(o.subId);
  }
  for (const [i, p] of list.entries()) {
    const today = !!a.first && i === 0;
    if (today && p.paise !== Math.round(a.first.total * 100)) continue;
    await book(a, p, today);
  }

  if (a.status === "created" && !agreed && Date.now() - new Date(a.createdAt).getTime() > UNFINISHED) {
    await stopOne(subId);
    return "off";
  }

  const nextAt = sub.charge_at && ["authenticated", "active"].includes(sub.status) ? new Date(sub.charge_at * 1000) : new Date(a.nextAt);
  let status = a.status;
  if (a.status !== "created") {
    if (["cancelled", "completed", "expired"].includes(sub.status)) status = "off";
    else if (sub.status === "halted") status = "problem";
    else status = "on";
    await setGraceFor(a.userId, status, nextAt, subId);
    if (status === "problem" && a.status !== "problem") await tell(a.userId, `autopay:halted:${subId}`, "Your plan payment failed", `Your bank did not pay ₹${a.total} for the ${a.def.name} plan. Please pay in Settings → Plan, so your account does not stop.`);
    if (status === "off" && a.status !== "off" && !a.stopWanted) await tell(a.userId, `autopay:off:${subId}`, "Auto-pay is off", "Your plan will not renew by itself any more. You can turn auto-pay on again in Settings → Plan.", "warning");
  } else if (["expired", "cancelled"].includes(sub.status)) status = "off";
  // Around the due day often, else twice a day; an agreement nobody finished is forgotten after some hours
  const soon = Math.abs(nextAt.getTime() - Date.now()) < 4 * DAY;
  const wait = status === "created" ? 10 * 60_000 : soon ? 30 * 60_000 : 12 * 3600_000;
  await AutoPay.updateOne({ subId }, { $set: { status, nextAt, nextCheckAt: status === "off" ? null : new Date(Date.now() + wait) } });
  return status;
}

/** Only the auto-pay that is on decides how long the account may wait for the bank. */
async function setGraceFor(userId: string, status: string, nextAt: Date, subId: string) {
  if (status === "on") return setGrace(userId, new Date(nextAt.getTime() + GRACE));
  if (!(await AutoPay.exists({ userId, status: "on", subId: { $ne: subId } }))) await setGrace(userId, null);
}

async function beginTrial(a: any) {
  const r = await User.updateOne(
    { _id: a.userId, planId: TRIAL_ID, trialWaiting: true },
    { $set: { trialWaiting: false, planExpiry: a.nextAt, planActivatedAt: new Date(), accountStatus: "active" } },
  );
  if (r.modifiedCount) logActivity({ userId: a.userId, type: "plan", status: "success", message: `Free trial started; then ${a.def.name}, ${TERM_NAME[a.months]} for ₹${a.total}` });
}

/** Stops one auto-pay at Razorpay. The plan itself stays until its end. */
async function stopOne(subId: string): Promise<boolean> {
  await AutoPay.updateOne({ subId }, { $set: { stopWanted: true, nextCheckAt: new Date() } });
  try {
    await razorpay(`/subscriptions/${subId}/cancel`, { cancel_at_cycle_end: false });
  } catch (e: any) {
    // Perhaps it had already ended
    const s = await razorpay(`/subscriptions/${subId}`).catch(() => null);
    if (!s || !["cancelled", "completed", "expired"].includes(s.status)) {
      console.error(`[autopay] ${subId} could not be stopped, it is tried again:`, e?.message);
      return false;
    }
  }
  const a: any = await AutoPay.findOneAndUpdate({ subId }, { $set: { status: "off", stopWanted: false, nextCheckAt: null } }).lean();
  if (a?.coupon) await giveBack(subId).catch((e) => console.error("[autopay] coupon:", e?.message));
  if (a) await setGraceFor(a.userId, "off", new Date(), subId);
  return true;
}

/** Turns auto-pay off for an account. false = Razorpay did not answer; the worker goes on trying. */
export async function stopAutoPay(userId: string): Promise<boolean> {
  const open: any[] = await AutoPay.find({ userId, status: { $ne: "off" } }).select("subId").lean();
  let all = true;
  for (const o of open) all = (await stopOne(o.subId)) && all;
  return all;
}

export const autoPayOf = (userId: string): Promise<any> => AutoPay.findOne({ userId, status: { $in: ["on", "problem"] }, stopWanted: false }).sort({ createdAt: -1 }).lean() as any;

/** For the worker: agreements and payments whose answer never reached us, and the ones that have to be stopped. */
export async function checkAutoPays(): Promise<number> {
  const due: any[] = await AutoPay.find({ nextCheckAt: { $ne: null, $lte: new Date() } }).sort({ nextCheckAt: 1 }).limit(40).select("subId stopWanted").lean();
  for (const a of due) {
    try {
      // Payments first: one that came in before the stop still counts
      await syncAutoPay(a.subId);
      if (a.stopWanted) await stopOne(a.subId);
    } catch (e: any) {
      console.error("[autopay] check:", a.subId, e?.message);
      await AutoPay.updateOne({ subId: a.subId }, { $set: { nextCheckAt: new Date(Date.now() + 15 * 60_000) } });
    }
  }
  return due.length;
}
