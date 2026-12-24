/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → Plans (AllChat admin only): price and contents of the yearly plans. */
import { billingProfile, sellerReady } from "@/lib/bills";
import { connectDB } from "@/lib/mongodb";
import { cleanPlan, cleanRules, TRIAL_ID } from "@/lib/plan-features";
import { allPlans, savePlan, saveRules, signupRules } from "@/lib/plans";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { rechargeReady } from "@/lib/recharge";
import User from "@/models/User";

async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}

export async function GET() {
  const no = await denied();
  if (no) return no;
  const now = new Date();
  const [plans, rules, profile, rows, soon] = await Promise.all([
    allPlans(),
    signupRules(),
    billingProfile(),
    User.aggregate([{ $match: { planId: { $gt: "" }, planExpiry: { $gt: now } } }, { $group: { _id: "$planId", n: { $sum: 1 } } }]),
    User.find({ parentTenantId: { $in: [null, ""] }, planExpiry: { $gt: now, $lte: new Date(now.getTime() + 30 * 24 * 3600_000) } }).select("name planId planExpiry").sort({ planExpiry: 1 }).limit(50).lean<any[]>(),
  ]);
  return Response.json({
    success: true, plans, rules,
    ready: { razorpay: rechargeReady(), seller: sellerReady(profile) },
    users: Object.fromEntries(rows.map((r: any) => [r._id, r.n])),
    soon: soon.map((u) => ({ id: String(u._id), name: u.name, plan: u.planId === TRIAL_ID ? "Free trial" : plans.find((p) => p.id === u.planId)?.name || "", expiry: u.planExpiry })),
  });
}

/** { plan: { id, name, price, … } } or { rules: { on, days, minMonths, … } } */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const { plan: raw, rules } = await req.json().catch(() => ({}));
  if (rules && typeof rules === "object") {
    const clean = cleanRules(rules);
    if (typeof clean === "string") return Response.json({ success: false, message: clean }, { status: 400 });
    await saveRules(clean);
    return Response.json({ success: true, rules: clean });
  }
  const id = (["basic", "growth", "pro"] as const).find((x) => x === raw?.id);
  if (!id) return Response.json({ success: false, message: "Plan not found" }, { status: 404 });
  const plan = cleanPlan(raw, id);
  if (typeof plan === "string") return Response.json({ success: false, message: plan }, { status: 400 });
  await savePlan(plan);
  return Response.json({ success: true, plan });
}
