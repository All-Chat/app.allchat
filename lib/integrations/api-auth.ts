/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import ApiCall from "@/models/ApiCall";
import ApiKey from "@/models/ApiKey";
import User from "@/models/User";
import { checkLimit, incrementUsage, limitGuard } from "@/lib/limits";
import { canAccessUser } from "@/lib/admin-users";
import { planOver } from "@/lib/plan-over";
import { findEndpoint } from "@/lib/rest-api";
import { clearFailures, clientIp, lockedSeconds, recordFailure } from "@/lib/login-throttle";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/passwords";
import { decryptSecret, encryptSecret } from "@/lib/totp";
import { sha256 } from "@/lib/integrations/server";
import { isAppBlocked } from "@/lib/integration-access";

/** Logged-in dashboard user id, or null. */
export async function sessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return (session?.user as any)?.id || null;
}

export function newApiKey() {
  const key = `ac_live_${crypto.randomBytes(24).toString("base64url")}`;
  return { key, prefix: key.slice(0, 14), hash: sha256(key) };
}

/** Why this account can't have one more active key, or null */
async function noRoomForKey(userId: string): Promise<NextResponse | null> {
  if ((await ApiKey.countDocuments({ userId, revokedAt: null })) >= 10)
    return NextResponse.json({ success: false, message: "There can be up to 10 active keys. Turn one off first." }, { status: 400 });
  return limitGuard(userId, "apiKeys");
}

/** Turns a key on again: the same key works as before. */
export async function restoreApiKey(id: string): Promise<{ doc: any } | NextResponse> {
  const old: any = await ApiKey.findOne({ _id: id, revokedAt: { $ne: null } }).select("userId").lean();
  if (!old) return NextResponse.json({ success: false, message: "Key not found" }, { status: 404 });
  const full = await noRoomForKey(String(old.userId));
  if (full) return full;
  const doc: any = await ApiKey.findOneAndUpdate({ _id: id, revokedAt: { $ne: null } }, { $set: { revokedAt: null } }).lean();
  if (doc) await incrementUsage(String(old.userId), "apiKeys");
  return { doc: doc || old };
}

/** A new key for an account, or the answer that refuses it. The password is asked before the key is shown again. */
export async function createApiKey(userId: string, name: unknown, password: unknown, groups: string[] = [], customers = false): Promise<{ key: string; doc: any } | NextResponse> {
  const weak = passwordProblem(String(password || ""));
  if (weak) return NextResponse.json({ success: false, message: `Password to see the key: ${weak}` }, { status: 400 });
  const full = await noRoomForKey(userId);
  if (full) return full;
  const { key, prefix, hash } = newApiKey();
  const doc = await ApiKey.create({ userId, name: String(name || "").trim().slice(0, 60) || "API key", prefix, hash, groups, customers, secret: encryptSecret(key), viewPassword: await hashPassword(String(password)) });
  await incrementUsage(userId, "apiKeys");
  return { key, doc };
}

/** Shows a key again after its password. Wrong tries are slowed down like at the login. userId = only a key of this account */
export async function showApiKey(req: Request, id: string, password: unknown, userId?: string): Promise<NextResponse> {
  const no = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
  const k: any = /^[a-f\d]{24}$/i.test(id) ? await ApiKey.findOne({ _id: id, revokedAt: null, ...(userId ? { userId } : {}) }).select("+secret +viewPassword").lean() : null;
  if (!k) return no("Key not found", 404);
  if (!k.secret || !k.viewPassword) return no("This older key can't be shown again. Create a new one.", 400);
  const name = `apikey:${id}`, ip = clientIp(req.headers), wait = await lockedSeconds(name, ip);
  if (wait) return no(`Too many wrong tries. Wait ${wait} seconds and try again.`, 429);
  if (!(await verifyPassword(k.viewPassword, String(password || ""))).ok) { await recordFailure(name, ip); return no("The password is wrong.", 403); }
  await clearFailures(name);
  try { return NextResponse.json({ success: true, key: decryptSecret(k.secret) }, { headers: { "Cache-Control": "no-store" } }); } catch { return no("This key can't be read any more. Create a new one.", 500); }
}

/** Which key a request came with, for the report */
const callers = new WeakMap<Request, { keyId: string; userId: string; customerId?: string }>();

/** Around every address of the API: saves how the call went. Calls with an unknown key belong to nobody and are not saved. */
export function logged<R extends Request>(handler: (req: R) => Promise<Response>) {
  return async (req: R): Promise<Response> => {
    const start = Date.now();
    const res = await handler(req);
    const who = callers.get(req);
    if (!who) return res;
    // Read only where something is needed from it, never a long list
    const d: any = (!res.ok || req.method === "POST") && (res.headers.get("content-type") || "").includes("json") ? await res.clone().json().catch(() => null) : null;
    const ok = res.ok && d?.success !== false;
    ApiCall.create({
      ...who, method: req.method, path: new URL(req.url).pathname.replace(/^\/api\/v1/, "").slice(0, 200) || "/", ok, status: res.status, ms: Date.now() - start,
      error: ok ? "" : String(d?.error || d?.message || "").slice(0, 300), messageId: ok && typeof d?.messageId === "string" ? d.messageId : "",
      ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 60),
    }).catch((e: any) => console.warn("[rest api] call not saved:", e?.message));
    return res;
  };
}

/** Whose account the call is for, or the answer that refuses it: the key's owner, or the customer of theirs in X-Customer-Id. Every call counts for the owner's limit "REST API Calls". */
export async function apiUserId(req: Request): Promise<string | NextResponse> {
  const auth = req.headers.get("authorization") || "";
  const key = (auth.toLowerCase().startsWith("bearer ") ? auth.slice(7) : req.headers.get("x-api-key") || "").trim();
  if (!key.startsWith("ac_live_")) return UNAUTHORIZED();
  await connectDB();
  const doc: any = await ApiKey.findOneAndUpdate(
    { hash: sha256(key), revokedAt: null },
    { $set: { lastUsedAt: new Date() } },
    { new: true }
  ).lean();
  if (!doc) {
    // A key that was turned off still shows in the report
    const old: any = await ApiKey.findOne({ hash: sha256(key) }).select("userId").lean();
    if (old) callers.set(req, { keyId: String(old._id), userId: String(old.userId) });
    return UNAUTHORIZED();
  }
  const userId = String(doc.userId);
  callers.set(req, { keyId: String(doc._id), userId });
  // Only for the customers the admin chose: for the others its keys stop working.
  if (await isAppBlocked(userId, "rest-api")) return UNAUTHORIZED();
  const user: any = await User.findById(userId).select("accountStatus planExpiry graceUntil isReseller").lean();
  if (!user || user.accountStatus === "suspended") return apiError(403, "This account is switched off. Please contact your admin.");
  if (planOver(user)) return apiError(403, "The plan of this account has ended.");
  const path = new URL(req.url).pathname.replace(/^\/api\/v1/, "").replace(/\/$/, "");
  const group = findEndpoint(req.method === "HEAD" ? "GET" : req.method, path)?.group;
  const customerId = (req.headers.get("x-customer-id") || "").trim();
  if ((group?.forCustomers || customerId) && !(doc.customers && user.isReseller)) return apiError(403, "This key may not have customers. Ask for a key that may.");
  if (group && !group.forCustomers && doc.groups?.length && path !== "/me" && !doc.groups.includes(group.title)) return apiError(403, `This key may not use "${group.title}".`);
  if (customerId) {
    if (group?.forCustomers) return apiError(400, "Leave out X-Customer-Id for the addresses under /customers");
    if (!(await canAccessUser({ kind: "reseller", reseller: { _id: userId } }, customerId))) return apiError(404, "Customer not found");
    callers.set(req, { keyId: String(doc._id), userId, customerId });
    const customer: any = await User.findById(customerId).select("accountStatus planExpiry graceUntil").lean();
    if (!customer || customer.accountStatus === "suspended") return apiError(403, "This customer is switched off.");
    if (planOver(customer)) return apiError(403, "The plan of this customer has ended.");
  }
  const limit = await checkLimit(userId, "apiCalls");
  if (!limit.allowed) return apiError(429, limit.message || "Limit reached");
  await incrementUsage(userId, "apiCalls");
  return customerId || userId;
}

export function apiError(status: number, message: string) {
  return NextResponse.json({ success: false, error: message }, { status });
}

export const UNAUTHORIZED = () =>
  apiError(401, "Missing or invalid API key. Send it as 'Authorization: Bearer <key>'. Create keys in AllChat → Integrations → AllChat REST API.");
