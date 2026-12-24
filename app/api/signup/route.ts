/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { logActivity } from "@/lib/activity";
import { clearFailures, clientIp } from "@/lib/login-throttle";
import { connectDB } from "@/lib/mongodb";
import { hashPassword, passwordProblem } from "@/lib/passwords";
import { billingProfile, sellerReady } from "@/lib/bills";
import { TERMS, termPrice } from "@/lib/plan-features";
import { FREE_LIMIT } from "@/lib/autopay";
import { rechargeReady } from "@/lib/recharge";
import { makeRenewToken } from "@/lib/renew-token";
import { allPlans, signupRules } from "@/lib/plans";
import { accountOf, createDemo, openProof, ownSite, PROOF_COOKIE, readForm } from "@/lib/signup";
import User from "@/models/User";

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });
const forget = (res: NextResponse) => (res.cookies.delete(PROOF_COOKIE), res);

/** What the signup page shows: is it open, how many days are free, and who Google says this is. */
export async function GET(req: NextRequest) {
  await connectDB();
  const rules = await signupRules();
  const ready = (await ownSite(req.headers)) && !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
  const proof = openProof(req.cookies.get(PROOF_COOKIE)?.value);
  const [plans, profile] = await Promise.all([allPlans(), billingProfile()]);
  const months = TERMS.filter((m) => m >= rules.minMonths);
  // Without company details or Razorpay nobody can agree to pay, so nobody can start
  const payReady = !rules.autopay || (sellerReady(profile) && rechargeReady());
  const account = proof ? await accountOf(proof.id) : null;
  return NextResponse.json(
    { success: true, on: ready && rules.on && payReady, reset: ready, autoPay: rules.autopay, gstPercent: profile?.gstPercent ?? 18, freeLimit: FREE_LIMIT,
      plans: plans.filter((p) => p.on).map((p) => ({ id: p.id, name: p.name, line: p.line, badge: p.badge, points: p.points, terms: months.map((m) => ({ months: m, price: termPrice(p, m) })) })),
      days: rules.days, google: proof ? { email: proof.email, name: proof.name } : null, account: account?.name || "" },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

/** { business, name, phone, password, terms } makes the account; { newPassword } sets a new password for the account of this Google login. */
export async function POST(req: NextRequest) {
  if (!(await ownSite(req.headers))) return fail("Please ask the owner of this website for an account.", 403);
  const proof = openProof(req.cookies.get(PROOF_COOKIE)?.value);
  if (!proof) return fail("Please continue with Google again.", 401);
  const body: any = await req.json().catch(() => ({}));
  await connectDB();
  const account = await accountOf(proof.id);

  if (typeof body.newPassword === "string") {
    if (!account) return fail("No account belongs to this Google login. Please ask your admin for a new password.", 404);
    const weak = passwordProblem(body.newPassword);
    if (weak) return fail(weak);
    const now = new Date();
    // Logins with the old password end too
    await User.updateOne({ _id: account._id }, { $set: { password: await hashPassword(body.newPassword), passwordChange: { at: now, by: "Google login" }, sessionsEndedAt: now } });
    await clearFailures(account.name);
    logActivity({ userId: String(account._id), type: "security", status: "success", message: "New password set with the Google login" });
    return forget(NextResponse.json({ success: true, name: account.name }));
  }

  if (account) return fail("You already have an account. Please log in.", 409);
  const rules = await signupRules();
  if (!rules.on) return fail("New signups are closed right now. Please contact us.", 403);
  const form = readForm(body);
  if (typeof form === "string") return fail(form);
  const basic = (await allPlans()).find((p) => p.id === "basic")!;
  try {
    const made = await createDemo(proof, form, basic, rules, { ip: clientIp(req.headers), userAgent: String(req.headers.get("user-agent") || "").slice(0, 300) });
    if (typeof made === "string") return fail(made, 409);
    logActivity({ userId: made.id, type: "user_created", status: "success", actorName: "Signup page", message: `Signed up alone, ${rules.days} days free${rules.autopay ? " after setting up auto-pay" : ""}` });
    // With this pass the page can set up auto-pay before the first login
    return forget(NextResponse.json({ success: true, name: made.name, pass: rules.autopay ? makeRenewToken(made.id) : "" }));
  } catch (e: any) {
    console.error("[signup]", e?.message);
    return fail("Your account could not be made. Please try again.", 500);
  }
}
