/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → Email (AllChat admin only): the mail account that sends the codes. */
import { emailOk } from "@/lib/gst";
import { mailProblem, sendMail } from "@/lib/mailer";
import { connectDB } from "@/lib/mongodb";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { encryptSecret } from "@/lib/totp";
import BillingProfile from "@/models/BillingProfile";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}

export async function GET() {
  const no = await denied();
  if (no) return no;
  const { passEnc, ...mail } = ((await BillingProfile.findById("allchat").select("mail").lean()) as any)?.mail || {};
  return Response.json({ success: true, mail, hasPassword: !!passEnc });
}

/** { mail: { host, port, user, password, from } } or { test: "someone@example.com" } */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const b: any = await req.json().catch(() => ({}));
  if (b.test !== undefined) {
    if (!emailOk(String(b.test))) return fail("The email address is not correct");
    try {
      await sendMail(String(b.test), "Test email from AllChat", "This is a test. Your mail account works.");
      return Response.json({ success: true });
    } catch (e) {
      return fail(mailProblem(e), 502);
    }
  }
  const m = b.mail || {};
  const host = String(m.host || "").trim().toLowerCase(), port = Number(m.port), user = String(m.user || "").trim(), from = String(m.from || "").trim();
  if (!/^[a-z\d.-]+\.[a-z]{2,}$/.test(host)) return fail("Enter the mail server, for example smtp.gmail.com");
  if (![465, 587].includes(port)) return fail("Choose the port 465 or 587");
  if (!emailOk(user)) return fail("Enter the email address that sends the codes");
  if (from && !emailOk(from)) return fail("The sender address is not correct");
  const old: any = await BillingProfile.findById("allchat").select("mail").lean();
  const password = String(m.password || "").trim();
  if (!password && (!old?.mail?.passEnc || old.mail.user !== user || old.mail.host !== host)) return fail("Enter the password of this email account");
  await BillingProfile.updateOne({ _id: "allchat" }, { $set: { mail: { host, port, user, from, passEnc: password ? encryptSecret(password) : old.mail.passEnc } } }, { upsert: true });
  return Response.json({ success: true });
}
