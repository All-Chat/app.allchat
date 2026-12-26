/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Coupon codes for plans and balance (Admin Panel → Coupons). The discount comes off the price before GST.
 * A coupon counts as used when the payment arrives, or when auto-pay is agreed; not when somebody only tries it.
 */
import Coupon from "@/models/Coupon";
import CouponUse from "@/models/CouponUse";
import { cleanCode, COUPON_PLANS, couponTag, type CouponRules } from "@/lib/coupon-math";
import { mergePlans, type PlanId } from "@/lib/plan-features";
import BillingProfile from "@/models/BillingProfile";

export type UsedCoupon = CouponRules & { id: string; once: boolean };
/** `later`: nothing is paid today (a free trial, or turning auto-pay on), so only a coupon for every payment fits */
export type CouponFor = { balance: true } | { plan: PlanId; later: boolean };

const WRONG = 15, WAIT = 15 * 60_000;
const wrong = new Map<string, { n: number; at: number }>();
const tooMany = (userId: string) => {
  const w = wrong.get(userId);
  return !!w && Date.now() - w.at < WAIT && w.n >= WRONG;
};
function countWrong(userId: string) {
  if (wrong.size > 5000) for (const [k, v] of wrong) if (Date.now() - v.at > WAIT) wrong.delete(k);
  const w = wrong.get(userId);
  wrong.set(userId, w && Date.now() - w.at < WAIT ? { n: w.n + 1, at: w.at } : { n: 1, at: Date.now() });
}

/** The coupon, or in words for the customer why it does not work. */
export async function findCoupon(raw: unknown, userId: string, use: CouponFor): Promise<UsedCoupon | string> {
  const code = cleanCode(raw);
  if (!code) return "Enter a coupon code.";
  if (tooMany(userId)) return "Too many wrong codes. Please try again in 15 minutes.";
  const c: any = await Coupon.findOne({ code }).lean();
  if (!c || !c.on) {
    countWrong(userId);
    return "This coupon code is not correct.";
  }
  if (c.endsAt && new Date(c.endsAt).getTime() < Date.now()) return "This coupon has ended.";
  if ("balance" in use) {
    if (!c.balance) return "This coupon does not work for adding balance.";
  } else if (!c.plans.includes(use.plan)) {
    if (!c.plans.length) return "This coupon works only for adding balance.";
    const p: any = await BillingProfile.findById("allchat").select("plans").lean();
    return `This coupon works only for ${mergePlans(p?.plans).filter((x) => c.plans.includes(x.id)).map((x) => x.name).join(" and ")}.`;
  } else if (use.later && !c.every) return "This coupon works when you pay for a plan, not for a plan that starts later.";
  const id = String(c._id);
  const [mine, all] = await Promise.all([c.once ? CouponUse.exists({ couponId: id, userId }) : null, c.maxUses ? CouponUse.countDocuments({ couponId: id }) : 0]);
  if (mine) return "You have already used this coupon.";
  if (c.maxUses && all >= c.maxUses) return "This coupon has been used up.";
  return { id, code: c.code, percent: c.percent, most: c.most || 0, plans: c.plans, balance: c.balance, every: c.every, once: c.once !== false };
}
/** For the page: what it gives, without how often it was used. */
export const forBuyer = (c: UsedCoupon) => ({ code: c.code, percent: c.percent, most: c.most, plans: c.plans, balance: c.balance, every: c.every, tag: couponTag(c) });

/** With a payment: { code, tag } as the customer saw it. null = no coupon was typed. */
export async function couponOf(raw: any, userId: string, use: CouponFor): Promise<UsedCoupon | string | null> {
  if (!raw || typeof raw !== "object" || !raw.code) return null;
  const c = await findCoupon(raw.code, userId, use);
  if (typeof c !== "string" && couponTag(c) !== raw.tag) return "This coupon has changed. Please remove it and enter it again.";
  return c;
}

/**
 * Notes that the coupon was used. false = this customer had already used it with another payment (two payment windows
 * open at once), so it gives nothing this time. Safe to call again for the same payment.
 */
export async function takeCoupon(c: UsedCoupon | null | undefined, userId: string, ref: string, what: string): Promise<boolean> {
  if (!c) return false;
  const _id = `${c.id}:${c.once ? userId : ref}`;
  try {
    await CouponUse.create({ _id, couponId: c.id, code: c.code, userId, ref, what });
    return true;
  } catch (e: any) {
    if (e?.code !== 11000) throw e;
    return !!(await CouponUse.exists({ _id, ref }));
  }
}
/** Adds what one payment saved, once per payment. */
export const addSaved = (ref: string, payment: string, saved: number) =>
  CouponUse.updateOne({ ref, payments: { $ne: payment } }, { $inc: { saved }, $push: { payments: payment } });
/** Auto-pay was turned off before anything was paid: the customer can use the coupon again. */
export const giveBack = (ref: string) => CouponUse.deleteOne({ ref, payments: { $size: 0 } });

// ------------------------------ Admin ------------------------------

const istDay = (d: Date | string) => new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Checks what the admin typed. Returns it, or what is wrong. */
export function cleanCoupon(raw: any): Record<string, unknown> | string {
  const code = cleanCode(raw?.code);
  const num = (v: unknown) => (v === "" || v === null || v === undefined ? 0 : Number(v));
  const percent = num(raw?.percent), most = num(raw?.most), maxUses = num(raw?.maxUses);
  const plans = COUPON_PLANS.filter((p) => Array.isArray(raw?.plans) && raw.plans.includes(p));
  if (code.length < 3 || code !== String(raw?.code ?? "").trim().toUpperCase()) return "Write a code with 3 to 20 letters or numbers, for example WELCOME10";
  if (!Number.isInteger(percent) || percent < 1 || percent > 90) return "Enter the discount from 1 to 90 percent";
  if (!Number.isInteger(most) || most < 0 || most > 10_00_000) return "Enter the biggest discount as a full amount, or leave it empty";
  if (!Number.isInteger(maxUses) || maxUses < 0 || maxUses > 10_00_000) return "Enter how many times it can be used, or leave it empty";
  if (!plans.length && !raw?.balance) return "Choose at least one plan, or adding balance";
  let endsAt: Date | null = null;
  if (raw?.endsOn) {
    // Until the end of that day in India
    endsAt = new Date(`${raw.endsOn}T23:59:59+05:30`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw.endsOn)) || isNaN(endsAt.getTime())) return "Choose a correct last day";
  }
  return { code, percent, most, maxUses, plans, balance: !!raw?.balance, every: !!plans.length && !!raw?.every, once: raw?.once !== false, on: raw?.on !== false, endsAt };
}

export async function listCoupons() {
  const [rows, sums] = await Promise.all([
    Coupon.find().sort({ createdAt: -1 }).limit(500).lean<any[]>(),
    CouponUse.aggregate([{ $group: { _id: "$couponId", n: { $sum: 1 }, saved: { $sum: "$saved" } } }]),
  ]);
  const used = new Map(sums.map((s: any) => [s._id, s]));
  return rows.map((c) => ({
    id: String(c._id), code: c.code, percent: c.percent, most: c.most || 0, plans: c.plans, balance: c.balance, every: c.every, once: c.once, maxUses: c.maxUses || 0, on: c.on,
    endsOn: c.endsAt ? istDay(c.endsAt) : "", ended: !!c.endsAt && new Date(c.endsAt).getTime() < Date.now(), used: used.get(String(c._id))?.n || 0, saved: Math.round((used.get(String(c._id))?.saved || 0) * 100) / 100,
  }));
}
