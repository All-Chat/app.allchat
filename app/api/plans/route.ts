/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { billingProfile, sellerReady } from "@/lib/bills";
import { askWhom } from "@/lib/ask-whom";
import { COUPON_PLANS } from "@/lib/coupon-math";
import { connectDB } from "@/lib/mongodb";
import { couponOf, findCoupon, forBuyer } from "@/lib/coupons";
import { agreementOk, autoPayBig, autoPayOf, FREE_LIMIT, resumeOf, startAutoPay, stopAutoPay, syncAutoPay } from "@/lib/autopay";
import { planOver } from "@/lib/plan-over";
import { allPlans, offersFor, planAccessOf, signupRules } from "@/lib/plans";
import { termPrice, TRIAL_ID } from "@/lib/plan-features";
import { lastBuyer, payerOf, readBuyer, rechargeReady, settleRecharge, signatureOk, startRecharge, tooManyTries } from "@/lib/recharge";
import { readRenewToken } from "@/lib/renew-token";
import AutoPay from "@/models/AutoPay";
import RechargeOrder from "@/models/RechargeOrder";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

/** The account that is logged in, or the one that gave its password on the login page after its plan ended. */
async function me(req: Request): Promise<any | null> {
  const pass = req.headers.get("x-renew-pass");
  const session: any = pass ? null : await getServerSession(authOptions);
  const id = pass ? readRenewToken(pass) : session?.user?.id;
  if (!id) return null;
  await connectDB();
  const user: any = await User.findById(id).select("name isTenant tenantId parentTenantId resellerId isReseller accountStatus planId planExpiry planDuration planAccess minPlanMonths trialWaiting graceUntil whatsappNumbers billTo kyc loginEmail twoFactor.enabled").lean();
  if (!user) return null;
  // Without the second step of the login the saved business details are not shown
  if (pass && user.twoFactor?.enabled) return { ...user, billTo: null, kyc: null, loginEmail: "" };
  return user;
}

/** The plan of this account and what it can buy. */
export async function GET(req: Request) {
  let user = await me(req);
  if (!user) return fail("Please log in again", 401);
  if (!user.parentTenantId) {
    // Perhaps they agreed, but the window was closed before it could tell us
    const open: any = await AutoPay.findOne({ userId: String(user._id), status: "created", createdAt: { $gt: new Date(Date.now() - 3 * 3600_000) } }).sort({ createdAt: -1 }).select("subId").lean();
    if (open && (await syncAutoPay(open.subId).catch(() => "created")) === "on") user = await me(req);
  }
  const profile = await billingProfile();
  // Without AllChat's company details there can be no bill, so nobody can pay yet
  const access = sellerReady(profile) && rechargeReady() ? planAccessOf(user) : "hide";
  const name = user.planId === TRIAL_ID ? "Free trial" : user.planId ? (await allPlans()).find((p) => p.id === user.planId)?.name || "" : "";
  const [rules, auto] = await Promise.all([signupRules(), user.parentTenantId ? null : autoPayOf(String(user._id))]);
  return Response.json({
    success: true,
    access,
    // autoPay: is it used for new payments; auto: the one of this account
    ask: askWhom(user), autoPay: rules.autopay, freeLimit: FREE_LIMIT, trialDays: rules.days, trialWaiting: !!user.trialWaiting,
    // Auto-pay is off and can be turned on for the running plan
    resume: auto || access !== "show" ? null : await resumeOf(user),
    auto: auto && { plan: auto.def.name, months: auto.months, total: auto.total, nextAt: auto.nextAt, problem: auto.status === "problem", asks: auto.total > FREE_LIMIT },
    current: user.parentTenantId ? null : { id: user.planId || "", name, expiry: user.planExpiry || null, active: !planOver(user) },
    plans: access === "hide" ? [] : (await offersFor(user)).map((p) => ({ ...p, creditFrom: undefined })),
    gstPercent: profile?.gstPercent ?? 18,
    buyer: lastBuyer(user),
  });
}

/** Is this coupon good for this plan? { code, planId, later } (later = nothing is paid today) */
export async function PATCH(req: Request) {
  const user = await me(req);
  if (!user) return fail("Please log in again", 401);
  if (planAccessOf(user) !== "show") return fail(`You can't buy a plan here. Please ask ${askWhom(user)}.`, 403);
  const b = await req.json().catch(() => ({}));
  const plan = COUPON_PLANS.find((p) => p === b.planId);
  if (!plan) return fail("Choose a plan first");
  const c = await findCoupon(b.code, String(user._id), { plan, later: b.later === true });
  return typeof c === "string" ? fail(c) : Response.json({ success: true, coupon: forBuyer(c) });
}

/** Every payment can have coupon: { code, tag }. { resume: true, months, buyer } turns auto-pay on for the running plan. Start a payment: { planId, months, buyer, pay, auto } (pay = the price the person saw, so it never changes silently) */
export async function POST(req: Request) {
  const user = await me(req);
  if (!user) return fail("Please log in again", 401);
  if (planAccessOf(user) !== "show" || user.accountStatus === "suspended") return fail(`You can't buy a plan here. Please ask ${askWhom(user)}.`, 403);
  if (!rechargeReady() || !sellerReady(await billingProfile())) return fail("Paying for a plan is not ready yet. Please ask your admin.", 503);
  const body = await req.json().catch(() => ({}));
  if (body.resume === true) {
    const [r, on] = await Promise.all([resumeOf(user), autoPayOf(String(user._id))]);
    if (on) return fail("Auto-pay is on already. Please reload the page.", 409);
    const plan = r && (await allPlans()).find((p) => p.id === r.planId);
    const months = Number(body.months);
    if (!r || !plan || !r.terms.some((x) => x.months === months)) return fail("Auto-pay can't be turned on for this plan. Please renew it instead.");
    const buyer = readBuyer(body.buyer);
    if (typeof buyer === "string") return fail(buyer);
    const coupon = await couponOf(body.coupon, String(user._id), { plan: plan.id, later: true });
    if (typeof coupon === "string") return fail(coupon);
    if ((await AutoPay.countDocuments({ userId: String(user._id), createdAt: { $gt: new Date(Date.now() - 3600_000) } })) >= 15) return fail("Too many tries. Please wait an hour.", 429);
    await User.updateOne({ _id: user._id }, { $set: { billTo: buyer } });
    try {
      const price = termPrice(plan, months);
      return Response.json({ success: true, prefill: payerOf(user, buyer.name), ...(await startAutoPay(user, { plan, months, price, credit: 0, extraDays: 0, creditFrom: [], pay: price, until: new Date(r.from), startsNow: false }, buyer, false, true, coupon)) });
    } catch (e: any) {
      console.error("[plans] auto-pay on:", e?.message);
      return fail(`The payment window could not be opened. Please try again. (Razorpay: ${String(e?.message || "no answer").slice(0, 150)})`, 502);
    }
  }
  const offer = (await offersFor(user)).find((p) => p.id === body.planId);
  if (!offer) return fail("Choose a plan");
  if (offer.action === "no") return fail(offer.why);
  if (!offer.on && offer.action !== "renew") return fail("This plan is not sold any more");
  const term = offer.terms.find((t) => t.months === Number(body.months));
  if (!term) return fail("This time is not offered. Please choose a longer one.");
  // A credit gets a little smaller while the page is open; that is fine. A new price is not.
  if (Math.abs(Number(body.pay) - term.pay) > Math.max(1, term.credit * 0.02)) return fail("The price has changed. Please reload the page and look again.", 409);
  if (await tooManyTries(String(user._id))) return fail("Too many tries. Please wait an hour.", 429);
  const { action, why, terms, creditFrom, ...plan } = offer;
  void [why, terms, creditFrom];
  const buyer = readBuyer(body.buyer);
  if (typeof buyer === "string") return fail(buyer);
  const coupon = await couponOf(body.coupon, String(user._id), { plan: plan.id, later: action === "trial" });
  if (typeof coupon === "string") return fail(coupon);
  await User.updateOne({ _id: user._id }, { $set: { billTo: buyer } });
  const choice = { plan, months: term.months, price: term.price, credit: term.credit, extraDays: term.extraDays, creditFrom: term.credit ? offer.creditFrom || [] : [] };
  try {
    const trial = offer.action === "trial";
    // Auto-pay belongs to every plan. Only above the free limit the customer may pay once instead (UPI can't do it then).
    if (trial || (await signupRules()).autopay) {
      const big = await autoPayBig(term, trial, coupon);
      if (trial || !big || body.auto === true) {
        if ((await AutoPay.countDocuments({ userId: String(user._id), createdAt: { $gt: new Date(Date.now() - 3600_000) } })) >= 15) return fail("Too many tries. Please wait an hour.", 429);
        try {
          return Response.json({ success: true, prefill: payerOf(user, buyer.name), ...(await startAutoPay(user, { ...choice, pay: term.pay, until: new Date(term.until), startsNow: term.startsNow }, buyer, trial, false, coupon)) });
        } catch (e: any) {
          // A trial needs the agreement. A plan can still be paid once, so nobody is stuck.
          if (trial) throw e;
          console.error("[plans] auto-pay could not start, paid once instead:", e?.message);
        }
      }
    }
    return Response.json({ success: true, prefill: payerOf(user, buyer.name), ...(await startRecharge(user, term.pay, buyer, choice, coupon)) });
  } catch (e: any) {
    console.error("[plans] start:", e?.message);
    return fail(`The payment window could not be opened. Please try again. (Razorpay: ${String(e?.message || "no answer").slice(0, 150)})`, 502);
  }
}

/** Turn auto-pay off. The plan stays until its end. */
export async function DELETE(req: Request) {
  const user = await me(req);
  if (!user || user.parentTenantId) return fail("Please log in again", 401);
  if (!(await stopAutoPay(String(user._id)))) return fail("Razorpay did not answer. We go on trying to turn it off. Please look again in some minutes.", 502);
  return Response.json({ success: true });
}

/** After the Razorpay window: { razorpay_order_id or razorpay_subscription_id, razorpay_payment_id, razorpay_signature } */
export async function PUT(req: Request) {
  const user = await me(req);
  if (!user) return fail("Please log in again", 401);
  const b = await req.json().catch(() => ({}));
  if (b.razorpay_subscription_id) {
    const subId = String(b.razorpay_subscription_id), payment = String(b.razorpay_payment_id || "");
    if (!agreementOk(subId, payment, String(b.razorpay_signature || ""))) return fail("This payment could not be checked.", 400);
    if (!(await AutoPay.exists({ subId, userId: String(user._id) }))) return fail("Payment not found", 404);
    const status = await syncAutoPay(subId, payment).catch((e: any) => (console.error("[plans] auto-pay:", e?.message), "created"));
    return Response.json({ success: true, paid: status === "on" });
  }
  const orderId = String(b.razorpay_order_id || "");
  if (!signatureOk(orderId, String(b.razorpay_payment_id || ""), String(b.razorpay_signature || ""))) return fail("This payment could not be checked.", 400);
  if (!(await RechargeOrder.exists({ orderId, userId: String(user._id), kind: "plan" }))) return fail("Payment not found", 404);
  const paid = await settleRecharge(orderId).catch((e: any) => (console.error("[plans] settle:", e?.message), "waiting"));
  return Response.json({ success: true, paid: paid === "paid" });
}
