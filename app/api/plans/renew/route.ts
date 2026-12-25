/* eslint-disable @typescript-eslint/no-explicit-any */
import { clearFailures, clientIp, lockedSeconds, recordFailure } from "@/lib/login-throttle";
import { askWhom } from "@/lib/ask-whom";
import { connectDB } from "@/lib/mongodb";
import { verifyPassword } from "@/lib/passwords";
import { planOver } from "@/lib/plan-over";
import { planAccessOf } from "@/lib/plans";
import { makeRenewToken } from "@/lib/renew-token";
import User from "@/models/User";

/** `closed`: this account can't pay here, so the login page shows no button. */
const fail = (message: string, status = 400) => Response.json({ success: false, message, closed: status === 403 }, { status });

/** Login page, when the plan has ended: { name, password } → a pass that only works for /api/plans. */
export async function POST(req: Request) {
  const { name, password } = await req.json().catch(() => ({}));
  if (typeof name !== "string" || typeof password !== "string" || !name || !password) return fail("Enter your username and password");
  await connectDB();
  const ip = clientIp(req.headers);
  if (await lockedSeconds(name, ip)) return fail("Too many wrong tries. Please wait a little.", 429);
  const user: any = await User.findOne({ name }).select("password accountStatus planExpiry graceUntil planId planAccess parentTenantId resellerId isReseller").lean();
  if (!user || !(await verifyPassword(user.password, password)).ok) {
    await recordFailure(name, ip);
    return fail("Wrong username or password", 401);
  }
  await clearFailures(name);
  if (user.accountStatus === "suspended") return fail("Your account is suspended. Please ask your admin.", 403);
  if (user.parentTenantId) return fail("Please ask the owner of your account to renew the plan.", 403);
  if (!planOver(user)) return fail("Your plan is active. Please log in.", 409);
  if (planAccessOf(user) !== "show") return fail(`Please ask ${askWhom(user)} to renew your plan.`, 403);
  return Response.json({ success: true, pass: makeRenewToken(String(user._id)) });
}
