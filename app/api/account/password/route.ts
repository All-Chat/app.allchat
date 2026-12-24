/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Settings → Security: change your own password.
 * POST { current, password }   the current one is needed; afterwards every device has to log in again
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { logActivity } from "@/lib/activity";
import { clearFailures, clientIp, lockedSeconds, recordFailure } from "@/lib/login-throttle";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/passwords";
import { endLogins } from "@/lib/session-end";
import User from "@/models/User";

export const runtime = "nodejs";
const bad = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

export async function POST(req: Request) {
  const session: any = await getServerSession(authOptions);
  const me = session?.user;
  if (!me?.id) return bad("Please log in again.", 401);
  if (me.originalId && String(me.originalId) !== String(me.id)) return bad("You are viewing another user's dashboard. Go back to your own account to change your password.", 403);

  const b: any = await req.json().catch(() => ({}));
  const current = String(b?.current || "");
  const password = String(b?.password || "");
  if (!current) return bad("Enter your current password.");
  const weak = passwordProblem(password);
  if (weak) return bad(weak);
  if (password === current) return bad("Choose a password that is different from the current one.");

  await connectDB();
  const user: any = await User.findById(me.id).select("name password").lean();
  if (!user) return bad("Account not found.", 404);

  // Same limit on wrong tries as the login page
  const ip = clientIp(req.headers);
  const wait = await lockedSeconds(user.name, ip);
  if (wait) return bad(`Too many wrong tries. Wait ${wait} seconds and try again.`, 429);
  if (!(await verifyPassword(user.password, current)).ok) {
    await recordFailure(user.name, ip);
    return bad("Your current password is wrong.", 403);
  }
  await clearFailures(user.name);

  await User.collection.updateOne({ _id: user._id }, { $set: { password: await hashPassword(password), passwordChange: { at: new Date(), by: "the user" } } });
  await endLogins(String(user._id));
  logActivity({ userId: String(user._id), type: "security", status: "success", message: "Password changed by the user" });
  return NextResponse.json({ success: true });
}
