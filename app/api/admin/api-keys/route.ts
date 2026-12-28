/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Admin Panel → REST API → API keys (AllChat admin only).
 * GET               every key with its owner and all its calls;  ?find=text  customers to make a key for
 * POST   { userId, name, password, groups, allow, customers }   a new key. allow = also open the REST API for this customer;
 *        customers = how many customers of its own the account may have with this key (it becomes a reseller)
 * POST   { outside: { name }, name, password, groups }   a key for someone who does not use AllChat
 * POST   { show: id, password }   the whole key
 * POST   { mail: id, to, note }   emails the key: token in the text and in the PDF guide
 * PATCH  { id }     turns a key that is off on again
 * DELETE ?id=       turns a key off;  &forever=1 removes a key that is off
 */
import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { guideFile } from "@/lib/api-guide-files";
import { keyMail } from "@/lib/api-key-mail";
import { emailOk } from "@/lib/gst";
import { mailProblem, mailReady, sendMail } from "@/lib/mailer";
import { logActivity } from "@/lib/activity";
import { clearBlockedAppsCache, isAppBlocked } from "@/lib/integration-access";
import { createApiKey, restoreApiKey, showApiKey } from "@/lib/integrations/api-auth";
import { decrementUsage } from "@/lib/limits";
import { hashPassword, passwordProblem } from "@/lib/passwords";
import { connectDB } from "@/lib/mongodb";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { PLAIN_GROUPS } from "@/lib/rest-api";
import ApiCall from "@/models/ApiCall";
import ApiKey from "@/models/ApiKey";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}

export async function GET(req: Request) {
  const no = await denied();
  if (no) return no;
  const find = new URL(req.url).searchParams.get("find");
  if (find !== null) {
    const word = new RegExp(find.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const users: any[] = await User.find({ $or: [{ name: word }, { email: word }, { loginEmail: word }] }).select("name email loginEmail isReseller maxResellerCustomers resellerId parentTenantId").sort({ name: 1 }).limit(20).lean();
    return NextResponse.json({ success: true, users: await Promise.all(users.map(async (u) => ({ id: String(u._id), name: u.name || "", email: u.loginEmail || u.email || "", allowed: !(await isAppBlocked(String(u._id), "rest-api")), mayHave: !u.resellerId && !u.parentTenantId, customers: u.isReseller ? u.maxResellerCustomers || 0 : 0 }))) });
  }
  // shortcut: the newest 2000 keys, add pages when there are more
  const keys: any[] = await ApiKey.find().select("+secret +viewPassword").sort({ createdAt: -1 }).limit(2000).lean();
  const [users, calls] = await Promise.all([
    User.find({ _id: { $in: keys.map((k) => k.userId) } }).select("name email loginEmail").lean<any[]>(),
    ApiCall.aggregate([{ $group: { _id: "$keyId", ok: { $sum: { $cond: ["$ok", 1, 0] } }, failed: { $sum: { $cond: ["$ok", 0, 1] } } } }]),
  ]);
  const owner = new Map(users.map((u) => [String(u._id), u])), count = new Map(calls.map((c: any) => [c._id, c]));
  return NextResponse.json({
    success: true,
    keys: keys.map((k) => {
      const u = owner.get(String(k.userId)), c = count.get(String(k._id));
      return { id: String(k._id), userId: String(k.userId), user: u?.name || u?.email || "Deleted user", email: u?.loginEmail || u?.email || "", name: k.name, prefix: k.prefix, groups: k.groups || [], customers: !!k.customers, hasSecret: !!k.secret, canShow: !!k.secret && !!k.viewPassword, off: !!k.revokedAt, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt, ok: c?.ok || 0, failed: c?.failed || 0 };
    }),
  });
}

/**
 * An account for someone who only uses the API. Messages, limits and money belong to an account, so it needs one,
 * but nobody knows its password: it is only for the key until the admin sets one under Users.
 * Its WhatsApp number comes later, with "Connect with Meta" (REST API, POST /connect-link).
 */
async function outsideAccount(o: any): Promise<string | NextResponse> {
  const name = String(o.name || "").trim().slice(0, 80);
  if (!name) return fail("Type the name of the person or company");
  if (await User.exists({ name })) return fail("An AllChat account with this name exists already. Choose it under AllChat customer, or type another name.");
  const user: any = await User.create({ name, password: await hashPassword(randomBytes(32).toString("hex")), restApi: true });
  logActivity({ userId: String(user._id), type: "user_created", status: "success", actorName: "AllChat admin", message: `Account ${name} created for the REST API by AllChat admin` });
  return String(user._id);
}

async function mailKey(req: Request, b: any) {
  const to = String(b.to || "").trim(), note = String(b.note || "").trim().slice(0, 1000);
  if (!emailOk(to)) return fail("The email address is not correct");
  const k: any = mongoose.isValidObjectId(b.mail) ? await ApiKey.findOne({ _id: b.mail, revokedAt: null }).select("+secret").lean() : null;
  if (!k) return fail("Key not found, or it is turned off", 404);
  if (!(await mailReady())) return fail("No mail account is set up yet. Do it under Admin Panel, Email.");
  const u: any = await User.findById(k.userId).select("name email loginEmail").lean();
  if (!u) return fail("Customer not found", 404);
  const g = await guideFile(k, u, new URL(req.url).origin);
  if (!g.key) return fail("This older key was saved without the full token, so it can't be sent. Create a new one.");
  const m = keyMail({ brand: g.brand.name, colour: g.brand.isWhiteLabel ? g.brand.primaryColor : "#059669", customer: u.name || "", keyName: k.name, key: g.key, base: g.base, note, customers: !!k.customers });
  try {
    await sendMail(to, m.subject, m.text, g.brand.name, { html: m.html, attachments: [{ filename: g.name, content: g.pdf, contentType: "application/pdf" }] });
  } catch (e) { return fail(mailProblem(e), 502); }
  logActivity({ userId: String(k.userId), type: "security", status: "info", actorName: "AllChat admin", message: `REST API key "${k.name}" sent to ${to} by AllChat admin` });
  return NextResponse.json({ success: true });
}

export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const b = await req.json().catch(() => ({}));
  if (b?.show) return showApiKey(req, String(b.show), b.password);
  if (b?.mail) return mailKey(req, b);
  // Checked before an account is made for it
  const weak = passwordProblem(String(b?.password || ""));
  if (weak) return fail(`Password to see the key: ${weak}`);
  if (Array.isArray(b?.groups) && b.groups.some((g: string) => !PLAIN_GROUPS.some((x) => x.title === g))) return fail("Unknown function");
  const most = b?.customers === undefined ? 0 : Number(b.customers);
  if (!Number.isInteger(most) || most < 0 || most > 100_000) return fail("Type how many customers they may add, up to 100000");
  let userId = String(b?.userId || "");
  if (b?.outside) {
    const made = await outsideAccount(b.outside);
    if (typeof made !== "string") return made;
    userId = made;
  }
  if (!mongoose.isValidObjectId(userId)) return fail("Choose a customer");
  const user: any = await User.findById(userId).select("name email resellerId parentTenantId").lean();
  if (!user) return fail("Customer not found", 404);
  if (most && (user.resellerId || user.parentTenantId)) return fail("This account belongs to a reseller or to a main account, so it can't have customers of its own.");
  const groups: string[] = Array.isArray(b.groups) ? b.groups : [];
  clearBlockedAppsCache();
  if (await isAppBlocked(userId, "rest-api")) {
    // The REST API stays hidden until the admin opens it for this customer
    if (b.allow !== true) return fail("The REST API is not open for this customer yet. Tick the box to open it.");
    await User.updateOne({ _id: userId }, { $set: { restApi: true } });
    clearBlockedAppsCache();
  }
  const made = await createApiKey(userId, b.name, b.password, groups.length === PLAIN_GROUPS.length ? [] : groups, most > 0);
  if (made instanceof NextResponse) return made;
  if (most) {
    await User.updateOne({ _id: userId }, { $set: { isReseller: true, maxResellerCustomers: most } });
    logActivity({ userId, type: "account_changed", status: "success", actorName: "AllChat admin", message: `Made a reseller (max ${most} customers) for the REST API` });
  }
  logActivity({ userId, type: "security", status: "info", actorName: "AllChat admin", message: `REST API key "${made.doc.name}" made by AllChat admin` });
  return NextResponse.json({ success: true, key: made.key, id: String(made.doc._id) });
}

export async function PATCH(req: Request) {
  const no = await denied();
  if (no) return no;
  const { id } = await req.json().catch(() => ({}));
  if (!mongoose.isValidObjectId(id)) return fail("Key not found", 404);
  const back = await restoreApiKey(String(id));
  if (back instanceof NextResponse) return back;
  logActivity({ userId: String(back.doc.userId), type: "security", status: "info", actorName: "AllChat admin", message: `REST API key "${back.doc.name}" restored by AllChat admin` });
  return NextResponse.json({ success: true });
}

export async function DELETE(req: Request) {
  const no = await denied();
  if (no) return no;
  const p = new URL(req.url).searchParams, id = p.get("id") || "";
  if (!mongoose.isValidObjectId(id)) return fail("Key not found", 404);
  if (p.get("forever") === "1") {
    // Only a key that is off. Its calls stay in the report
    const gone: any = await ApiKey.findOneAndDelete({ _id: id, revokedAt: { $ne: null } }).lean();
    if (!gone) return fail("Turn the key off first", 409);
    logActivity({ userId: String(gone.userId), type: "security", status: "info", actorName: "AllChat admin", message: `REST API key "${gone.name}" deleted by AllChat admin` });
    return NextResponse.json({ success: true });
  }
  const old: any = await ApiKey.findOneAndUpdate({ _id: id, revokedAt: null }, { $set: { revokedAt: new Date() } }).lean();
  if (old) {
    await decrementUsage(String(old.userId), "apiKeys");
    logActivity({ userId: String(old.userId), type: "security", status: "info", actorName: "AllChat admin", message: `REST API key "${old.name}" turned off by AllChat admin` });
  }
  return NextResponse.json({ success: true });
}
