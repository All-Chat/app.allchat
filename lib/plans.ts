/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Plans for 3, 6 or 12 months: who can buy which, what it costs now, and giving it after the payment (lib/recharge.ts) or by the admin.
 *  - Renewing the same plan adds the time after the current end. Extras the admin gave stay.
 *  - A bigger plan starts today. Unused days that were paid online are taken off the price.
 *  - A smaller plan can only be chosen when the current one has ended.
 */
import AccountAlert from "@/models/AccountAlert";
import BillingProfile from "@/models/BillingProfile";
import RechargeOrder from "@/models/RechargeOrder";
import User from "@/models/User";
import { mergePlans, mergeRules, type Plan, planAccessLists, planLimits, type SignupRules, termPrice, TERMS, TRIAL_ID } from "@/lib/plan-features";
import { capTeamOf } from "@/lib/team-levels";
import mongoose from "mongoose";

export type PlanAccess = "show" | "disable" | "hide";
export const PLAN_ACCESS: PlanAccess[] = ["show", "disable", "hide"];
const DAY = 24 * 3600_000;
export async function signupRules(): Promise<SignupRules> {
  const p: any = await BillingProfile.findById("allchat").select("signup").lean();
  return mergeRules(p?.signup);
}
export const saveRules = (rules: SignupRules) => BillingProfile.updateOne({ _id: "allchat" }, { $set: { signup: rules } }, { upsert: true });
/** The shortest plan this account may buy: its own rule, else the one for everyone. */
export const minMonthsOf = (user: any, rules: SignupRules) => ((TERMS as readonly number[]).includes(user?.minPlanMonths) ? user.minPlanMonths : rules.minMonths);

/** Nobody can pay for more than about this long ahead */
const MOST_AHEAD = 2 * 365 * DAY;

export async function allPlans(): Promise<Plan[]> {
  const p: any = await BillingProfile.findById("allchat").select("plans").lean();
  return mergePlans(p?.plans);
}
export const savePlan = (plan: Plan) => BillingProfile.updateOne({ _id: "allchat" }, { $set: { [`plans.${plan.id}`]: plan } }, { upsert: true });

/**
 * What the admin chose for this account. When nothing was chosen: hidden for resellers and their customers (the money
 * would go to AllChat) and for accounts without an end date, because a plan would only take things away from them.
 */
export function planAccessOf(user: any): PlanAccess {
  if (user?.parentTenantId) return "hide";
  if (PLAN_ACCESS.includes(user?.planAccess)) return user.planAccess;
  if (user?.resellerId || user?.isReseller) return "hide";
  return user?.planId || user?.planExpiry ? "show" : "hide";
}

export const planActive = (user: any, now = Date.now()) => !!user?.planExpiry && new Date(user.planExpiry).getTime() > now;
/** The same day some months later; 30 November + 3 months = 28 February. */
export const addMonths = (d: Date, months: number) => {
  const x = new Date(d);
  x.setMonth(x.getMonth() + months);
  if (x.getDate() !== d.getDate()) x.setDate(0);
  return x;
};
const date = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/** Paid plan time that is not used yet */
const openOrders = (userId: string, not = ""): Promise<any[]> =>
  RechargeOrder.find({ userId, kind: "plan", status: "paid", orderId: { $ne: not }, "plan.to": { $gt: new Date() }, "plan.endedAt": null }).select("orderId plan").lean() as any;

/** What the unused days are worth, in full rupees. */
export function unusedValue(orders: any[], now = Date.now()): number {
  const sum = orders.reduce((s, o) => {
    const from = new Date(o.plan.from).getTime(), to = new Date(o.plan.to).getTime();
    return s + (to > now && to > from ? (Number(o.plan.value) || 0) * Math.min(1, (to - Math.max(now, from)) / (to - from)) : 0);
  }, 0);
  return Math.floor(sum);
}

/** `creditFrom` = the paid orders the credit comes from; each can only be used once. */
export type PlanTerm = { months: number; price: number; credit: number; pay: number; until: string; extraDays: number; startsNow: boolean };
export type PlanOffer = Plan & { action: "buy" | "renew" | "upgrade" | "trial" | "no"; why: string; terms: PlanTerm[]; creditFrom?: string[] };
/** One plan for one length of time, ready to pay */
export type PlanChoice = { plan: Plan; months: number; price: number; credit: number; extraDays: number; creditFrom: string[] };

/** Every plan on sale, with what this account can do with it and what it costs now (before GST). */
export async function offersFor(user: any): Promise<PlanOffer[]> {
  const [plans, rules] = await Promise.all([allPlans(), signupRules()]);
  const months = TERMS.filter((m) => m >= minMonthsOf(user, rules));
  const now = Date.now();
  const active = planActive(user, now);
  const mine = plans.find((p) => p.id === user.planId);
  const team = user.tenantId ? await User.countDocuments({ parentTenantId: String(user.tenantId) }) : 0;
  const numbers = (user.whatsappNumbers || []).length;
  const open = active && mine ? await openOrders(String(user._id)) : [];
  const unused = unusedValue(open);
  return plans
    .filter((p) => p.on || p.id === user.planId)
    .map((p) => {
      const same = p.id === user.planId;
      const no = (why: string): PlanOffer => ({ ...p, action: "no", why, terms: months.map((m) => ({ months: m, price: termPrice(p, m), credit: 0, pay: termPrice(p, m), until: "", extraDays: 0, startsNow: false })) });
      const terms = (from: Date, unusedNow = 0): PlanTerm[] =>
        months.map((m) => {
          const price = termPrice(p, m), credit = Math.min(unusedNow, price - 1);
          const end = addMonths(from, m);
          // Unused days worth more than the price: the rest becomes extra days
          const extraDays = Math.floor(((unusedNow - credit) / price) * ((end.getTime() - from.getTime()) / DAY));
          return { months: m, price, credit, pay: price - credit, until: new Date(end.getTime() + extraDays * DAY).toISOString(), extraDays, startsNow: from.getTime() === now && !credit };
        });
      // Signed up and not started: any plan can be chosen for after the free trial
      if (user.trialWaiting) return { ...p, action: "trial", why: "", terms: terms(new Date(now)) };
      if (same) {
        const end = new Date(user.planExpiry || now);
        if (!user.planExpiry) return no("Your plan has no end date.");
        if (end.getTime() - now > MOST_AHEAD) return no(`Already paid until ${date(end)}.`);
        return { ...p, action: "renew", why: "", terms: terms(active ? end : new Date(now)) };
      }
      if (active && mine && p.price <= mine.price) return no(`You can choose this when your ${mine.name} plan ends on ${date(user.planExpiry)}.`);
      if (team + 1 > p.logins) return no(`Your team has ${team + 1} logins and this plan has ${p.logins}. Remove some first, or ask your admin.`);
      if (numbers > p.numbers) return no(`You use ${numbers} WhatsApp numbers and this plan has ${p.numbers}. Please ask your admin.`);
      // Time left that belongs to no named plan is kept
      const from = active && !mine ? new Date(user.planExpiry) : new Date(now);
      return { ...p, action: active && mine ? "upgrade" : "buy", why: "", terms: terms(from, unused), creditFrom: unused ? open.map((o) => String(o.orderId)) : [] };
    });
}

const plainLimits = (user: any) => JSON.parse(JSON.stringify(user.limits || {}));
const same = (a: any, b: any) => (Number(a?.max ?? -1) === -1 && Number(b?.max ?? -1) === -1) || (Number(a?.max) === Number(b?.max) && a?.period === b?.period);

/** What was there before, so the team can follow the change */
export type Before = { planExpiry: string | null; limits: any; hiddenReportActions: string[]; hiddenSidebarLinks: string[]; planId: string };
export const snapshot = (user: any): Before => ({
  planExpiry: user.planExpiry ? new Date(user.planExpiry).toISOString() : null,
  limits: plainLimits(user),
  hiddenReportActions: [...(user.hiddenReportActions || [])],
  hiddenSidebarLinks: [...(user.hiddenSidebarLinks || [])],
  planId: user.planId || "",
});

/** The fields that change when an account gets this plan. `old` = the plan it had: extra logins and numbers from the admin stay. */
export function planFields(user: any, plan: Plan, old?: Plan): Record<string, any> {
  const set: Record<string, any> = { planId: plan.id, ...planAccessLists(plan, user) };
  const extra = (now: number, had: number | undefined, next: number) => (had !== undefined && now > had ? Math.max(now, next) : next);
  for (const [key, limit] of Object.entries(planLimits(plan))) set[`limits.${key}`] = limit;
  const numbers = user.limits?.whatsappNumbers;
  if (old && Number(numbers?.max) === -1) set["limits.whatsappNumbers"] = { max: -1, period: "unlimited" };
  else set["limits.whatsappNumbers"] = { max: extra(Number(numbers?.max) || 0, old?.numbers, plan.numbers), period: "total" };
  // The demo blocked every app; the plan decides now
  if (user.planId === TRIAL_ID) set.disabledIntegrations = [];
  const logins = extra((Number(user.maxSubUsers) || 0) + 1, old?.logins, plan.logins);
  set.maxSubUsers = logins - 1;
  // More than one login needs a team
  if (logins > 1 && !user.isTenant) {
    set.isTenant = true;
    if (!user.tenantId) set.tenantId = new mongoose.Types.ObjectId().toString();
  }
  return set;
}

/** After the main account got a plan or more time: its users get the same end date, and what they had from the old plan changes too. */
export async function syncTeam(userId: string, before: Before) {
  const main: any = await User.findById(userId);
  if (!main?.tenantId || !main.isTenant) return;
  const users: any[] = await User.find({ parentTenantId: String(main.tenantId) });
  const now = plainLimits(main);
  const oldEnd = before.planExpiry ? new Date(before.planExpiry).getTime() : null;
  const newEnd: Date | null = main.planExpiry || null;
  for (const u of users) {
    const end = u.planExpiry ? new Date(u.planExpiry).getTime() : null;
    // Ended together with the main account (a user with an earlier date of its own keeps it)
    if (end !== null && oldEnd !== null && Math.abs(end - oldEnd) < 60_000) u.planExpiry = newEnd;
    else if (newEnd && (end === null || end > newEnd.getTime())) u.planExpiry = newEnd;
    if (u.accountStatus === "expired" && (!u.planExpiry || new Date(u.planExpiry) > new Date())) u.accountStatus = "active";
    if (before.planId !== (main.planId || "")) {
      const limits = plainLimits(u);
      for (const key of Object.keys(now)) {
        const had = before.limits?.[key], next = now[key], own = limits[key];
        const more = Number(next.max) !== -1 && (Number(own?.max ?? -1) === -1 || Number(own.max) > Number(next.max));
        if (same(own, had) || more) limits[key] = next;
      }
      u.limits = limits;
      u.markModified("limits");
      const opened = before.hiddenReportActions.filter((r) => !main.hiddenReportActions.includes(r));
      u.hiddenReportActions = [...new Set([...(u.hiddenReportActions || []).filter((r: string) => !opened.includes(r)), ...main.hiddenReportActions])];
      // Users below other users carry a copy of the locked pages
      const openedLinks = before.hiddenSidebarLinks.filter((l) => !main.hiddenSidebarLinks.includes(l));
      if (u.managerId) u.tenantHiddenSidebarLinks = (u.tenantHiddenSidebarLinks || []).filter((l: string) => !openedLinks.includes(l));
    }
    await u.save();
  }
  for (const u of await User.find({ parentTenantId: String(main.tenantId), managerId: null })) await capTeamOf(u);
}

/**
 * Gives the plan of a paid order, once: safe to call again after a crash.
 * Returns the user's name, or null when the account no longer exists.
 * `couponOk` false: the coupon was already used, so only the time that was really paid is given.
 */
export async function givePlan(order: any, couponOk = true): Promise<string | null> {
  const { orderId } = order;
  const userId = String(order.userId);
  const plan: Plan = order.plan.def;
  let saved = order.plan;
  for (let i = 0; i < 6; i++) {
    const user: any = await User.findById(userId).select("+rechargeOrders").lean();
    if (!user) return null;
    let given = (user.rechargeOrders || []).includes(orderId);
    if (!given) {
      const now = new Date();
      const active = planActive(user);
      const renew = user.planId === plan.id;
      const old = (await allPlans()).find((p) => p.id === user.planId);
      const end = user.planExpiry ? new Date(user.planExpiry) : now;
      // Auto-pay came some days after the end: the new time still starts at the end
      const late = order.plan.auto && end < now && now.getTime() - end.getTime() < 15 * DAY;
      const from = (active && (renew || !old)) || late ? end : now;
      let to = addMonths(from, order.plan.months || 12);
      // The unused days were already used by another payment: then this one only buys what was really paid
      const credited = order.plan.credit > 0 ? (await openOrders(userId, orderId)).filter((o) => (order.plan.creditFrom || []).includes(o.orderId)) : [];
      if (order.plan.credit > 0 && !credited.length) to = new Date(from.getTime() + (to.getTime() - from.getTime()) * ((order.amount + (order.discount || 0)) / order.plan.price));
      else to = new Date(to.getTime() + (order.plan.extraDays || 0) * DAY);
      if (!couponOk && order.discount > 0) to = new Date(from.getTime() + (to.getTime() - from.getTime()) * (order.amount / (order.amount + order.discount)));
      saved = { ...order.plan, from, to, before: snapshot(user), upgrade: active && !renew && !!old };
      await RechargeOrder.updateOne({ orderId }, { $set: { plan: saved } });
      const set: Record<string, any> = { ...(renew ? {} : planFields(user, plan, old)), planExpiry: to, planDuration: (order.plan.months || 12) === 12 ? "1y" : `${order.plan.months}mo`, planActivatedAt: now, trialWaiting: false };
      if (user.accountStatus !== "suspended") set.accountStatus = "active";
      const r = await User.updateOne({ _id: userId, rechargeOrders: { $ne: orderId }, planExpiry: user.planExpiry ?? null }, { $set: set, $push: { rechargeOrders: { $each: [orderId], $slice: -200 } } });
      given = r.modifiedCount > 0;
    }
    if (!given) continue; // changed by someone else at the same moment: look again
    if (saved.upgrade) await RechargeOrder.updateMany({ userId, kind: "plan", status: "paid", orderId: { $ne: orderId }, "plan.endedAt": null, paidAt: { $lte: saved.from } }, { $set: { "plan.endedAt": saved.from } });
    // Given by another process a moment ago: read what it saved
    if (!saved.before) saved = ((await RechargeOrder.findOne({ orderId }).select("plan").lean()) as any).plan;
    await syncTeam(userId, saved.before);
    await AccountAlert.updateMany({ userId, kind: "plan", dismissedAt: null }, { $set: { dismissedAt: new Date() } });
    return user.name;
  }
  throw new Error("The plan could not be saved, it is tried again");
}
