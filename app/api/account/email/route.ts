/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { logActivity } from "@/lib/activity";
import { authOptions } from "@/lib/auth";
import { sendCode, checkCode } from "@/lib/email-codes";
import { emailOk } from "@/lib/gst";
import { clientIp } from "@/lib/login-throttle";
import { mailProblem, mailReady } from "@/lib/mailer";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

/** Only the person who logged in, never someone who opened this dashboard: this email can set a new password. */
async function me(): Promise<any | null> {
  const u: any = (await getServerSession(authOptions))?.user;
  if (!u?.id || (u.originalId && String(u.originalId) !== String(u.id))) return null;
  await connectDB();
  return User.findById(u.id).select("name loginEmail").lean();
}
const NOT_YOU = "Only the owner of this login can change its email address.";

export async function GET() {
  const user = await me();
  return user ? Response.json({ success: true, email: user.loginEmail || "", ready: await mailReady() }) : fail(NOT_YOU, 403);
}

/** { email } sends a code to it */
export async function POST(req: Request) {
  const user = await me();
  if (!user) return fail(NOT_YOU, 403);
  const email = String((await req.json().catch(() => ({}))).email || "").trim().toLowerCase();
  if (!emailOk(email)) return fail("The email address is not correct");
  if (email === user.loginEmail) return fail("This email address is confirmed already");
  if (!(await mailReady())) return fail("Codes by email are not ready yet. Please ask your admin.", 503);
  try {
    const why = await sendCode(user, email, "email", clientIp(req.headers));
    return why ? fail(why, 429) : Response.json({ success: true });
  } catch (e) {
    console.error("[account email]", mailProblem(e));
    return fail("The email could not be sent. Please try again later.", 502);
  }
}

/** { code } confirms it */
export async function PUT(req: Request) {
  const user = await me();
  if (!user) return fail(NOT_YOU, 403);
  const email = await checkCode(String(user._id), "email", String((await req.json().catch(() => ({}))).code || ""));
  if (!email) return fail("This code is wrong or too old. Please check it, or ask for a new one.");
  if (await User.exists({ loginEmail: email, _id: { $ne: user._id } })) return fail("This email address belongs to another account.", 409);
  await User.updateOne({ _id: user._id }, { $set: { loginEmail: email } });
  logActivity({ userId: String(user._id), type: "security", status: "success", message: "Email address confirmed" });
  return Response.json({ success: true, email });
}
