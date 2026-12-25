/* eslint-disable @typescript-eslint/no-explicit-any */
/** "Your plan ends soon": told 15, 7, 3 and 1 days before, and when it has ended (lib/alerts.ts sends it). */
import User from "@/models/User";
import { addAlert } from "@/lib/alerts";
import AutoPay from "@/models/AutoPay";
import { planOver } from "@/lib/plan-over";
import { TRIAL_ID } from "@/lib/plan-features";
import { askWhom } from "@/lib/ask-whom";
import { planAccessOf } from "@/lib/plans";

const DAY = 24 * 3600_000;
export const TELL_AT = [1, 3, 7, 15];

/** Which reminder is due, or null: "end", 1, 3, 7 or 15. */
export function reminderFor(expiry: Date, now = Date.now()): "end" | number | null {
  const left = expiry.getTime() - now;
  if (left <= 0) return left > -2 * DAY ? "end" : null;
  return TELL_AT.find((d) => left <= d * DAY) ?? null;
}

export async function checkPlans(): Promise<number> {
  const now = Date.now();
  const users: any[] = await User.find({
    parentTenantId: { $in: [null, ""] },
    accountStatus: { $ne: "suspended" },
    "alerts.plan": { $ne: false },
    planExpiry: { $gt: new Date(now - 2 * DAY), $lte: new Date(now + TELL_AT[TELL_AT.length - 1] * DAY) },
  })
    .select("planExpiry graceUntil trialWaiting planId planAccess resellerId isReseller parentTenantId")
    .limit(1000)
    .lean();
  const autos = new Map(((await AutoPay.find({ userId: { $in: users.map((u) => String(u._id)) }, status: "on" }).select("userId total def.name").lean()) as any[]).map((a) => [a.userId, a]));
  let told = 0;
  for (const u of users) {
    const end = new Date(u.planExpiry);
    const step = reminderFor(end, now);
    if (step === null) continue;
    // Signed up but never started: nothing has ended
    if (u.trialWaiting) continue;
    const auto: any = autos.get(String(u._id));
    // With auto-pay the bank may take some days: "ended" is only true after that
    if (auto && (step === "end" ? !planOver(u, now) : step > 3)) continue;
    const demo = u.planId === TRIAL_ID;
    // A week is the whole demo: nothing to remind of on the first day
    if (demo && typeof step === "number" && step >= 7) continue;
    const what = demo ? "free trial" : "plan";
    const left = Math.ceil((end.getTime() - now) / DAY);
    const on = end.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
    const canPay = planAccessOf(u) === "show";
    const how = canPay ? (step === "end" ? (demo ? "Log in and choose a plan to go on." : "Log in with your password to renew it.") : demo ? "Choose a plan in Settings → Plan." : "Renew it in Settings → Plan.") : `Please ask ${askWhom(u)} to renew it.`;
    // The key is per end date, so each reminder is told once and a renewed plan starts again
    await addAlert([u._id], {
      key: `plan:${end.toISOString()}:${step}`,
      kind: "plan",
      level: auto && step !== "end" ? "good" : step === "end" || step === 1 ? "danger" : "warning",
      title: auto && step !== "end" ? `₹${auto.total.toLocaleString("en-IN")} will be taken soon` : step === "end" ? `Your ${what} has ended` : left <= 1 ? `Your ${what} ends within a day` : `Your ${what} ends in ${left} days`,
      text: auto && step !== "end" ? `Auto-pay takes it around ${on} for your ${auto.def.name} plan. Please keep enough money in your account. You can turn auto-pay off in Settings → Plan.` : step === "end" ? `It ended on ${on}. ${how}` : `It ends on ${on}. After that you can't log in and planned campaigns don't start. ${how}`,
      link: canPay ? "/settings#plan" : "",
    });
    told++;
  }
  return told;
}
