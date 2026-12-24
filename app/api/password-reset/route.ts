/* eslint-disable @typescript-eslint/no-explicit-any */
import { logActivity } from "@/lib/activity";
import { sendCode, checkCode } from "@/lib/email-codes";
import { clearFailures, clientIp, lockedSeconds, recordFailure } from "@/lib/login-throttle";
import { mailProblem, mailReady } from "@/lib/mailer";
import { connectDB } from "@/lib/mongodb";
import { hashPassword, passwordProblem } from "@/lib/passwords";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
/** By username, or by an email address that was confirmed */
const find = (who: string): Promise<any> => User.findOne(who.includes("@") ? { loginEmail: who.toLowerCase() } : { name: who }).select("name loginEmail accountStatus").lean() as any;

/** { who } sends a code. The answer is always the same, so nobody can find out who has an account. */
export async function POST(req: Request) {
  const who = String((await req.json().catch(() => ({}))).who || "").trim().slice(0, 200);
  if (!who) return fail("Enter your username or email address");
  await connectDB();
  if (!(await mailReady())) return fail("Codes by email are not ready yet. Please ask your admin for a new password.", 503);
  const user = await find(who);
  if (user?.loginEmail && user.accountStatus !== "suspended") {
    // Not waited for: the time of the answer would tell that this account exists
    void sendCode(user, user.loginEmail, "password", clientIp(req.headers))
      .then((why) => why && console.log("[password reset]", why))
      .catch((e) => console.error("[password reset]", mailProblem(e)));
  }
  return Response.json({ success: true, message: "If this account has a confirmed email address, a code is on its way. Please also look in Spam." });
}

/** { who, code, password } */
export async function PUT(req: Request) {
  const b = await req.json().catch(() => ({}));
  const who = String(b.who || "").trim().slice(0, 200), password = String(b.password || "");
  const weak = passwordProblem(password);
  if (weak) return fail(weak);
  await connectDB();
  const ip = clientIp(req.headers), lockName = `reset:${who.toLowerCase()}`;
  if (await lockedSeconds(lockName, ip)) return fail("Too many wrong codes. Please wait a little.", 429);
  const user = await find(who);
  const email = user ? await checkCode(String(user._id), "password", String(b.code || "")) : null;
  if (!email || email !== user.loginEmail) {
    await recordFailure(lockName, ip);
    return fail("This code is wrong or too old. Please check it, or ask for a new one.");
  }
  const now = new Date();
  await User.updateOne({ _id: user._id }, { $set: { password: await hashPassword(password), passwordChange: { at: now, by: "Code by email" }, sessionsEndedAt: now } });
  await Promise.all([clearFailures(user.name), clearFailures(lockName)]);
  logActivity({ userId: String(user._id), type: "security", status: "success", message: "New password set with a code by email" });
  return Response.json({ success: true, name: user.name });
}
