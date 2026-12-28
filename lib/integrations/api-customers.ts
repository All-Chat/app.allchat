/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * REST API → Customers: whoever has a key with the right "customers" builds a dashboard of their own on it and has
 * customers there. They are reseller customers, so the rules of lib/admin-users.ts count: money comes out of the
 * wallet of the key's owner, prices never go below theirs, and limits and plan never above.
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { AdminUsersError, createUser, deleteUser, updateUser } from "@/lib/admin-users";
import { graphFetch } from "@/lib/commerce";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { clearFailures, lockedSeconds, recordFailure } from "@/lib/login-throttle";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { planOver } from "@/lib/plan-over";
import type { Endpoint } from "@/lib/rest-api";
import User from "@/models/User";
import { apiError } from "./api-auth";

const ok = (d: object) => NextResponse.json({ success: true, ...d });
const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const FIELDS = "name accountStatus balance planExpiry priceMarketing priceUtility priceAuthentication maxEnabledCountries enabledCountries limits usage whatsappNumbers isTenant maxSubUsers createdAt";
/** What the API shows of a customer: never passwords or tokens */
const shown = (u: any) => ({
  id: String(u._id), name: u.name, status: u.accountStatus || "active", balance: Math.round((u.balance || 0) * 100) / 100, planExpiry: u.planExpiry || null,
  teamUsers: u.isTenant ? u.maxSubUsers || 0 : 0, createdAt: u.createdAt || null,
  numbers: (u.whatsappNumbers || []).map((n: any) => ({ id: String(n._id), phoneNumberId: n.whatsappPhoneNumberId, name: n.name || "", displayNumber: n.displayPhoneNumber || "" })),
});
const more = (u: any) => ({ ...shown(u), prices: { priceMarketing: u.priceMarketing, priceUtility: u.priceUtility, priceAuthentication: u.priceAuthentication, maxEnabledCountries: u.maxEnabledCountries || 0, enabledCountries: u.enabledCountries || [] }, limits: u.limits || {}, usage: u.usage || {} });

/** A WhatsApp number of the customer's own Meta account. Meta is asked first, so nobody can add a number they have no token for. */
async function addNumber(user: any, b: any) {
  const wabaId = text(b.wabaId), id = text(b.phoneNumberId), token = text(b.accessToken);
  if (!/^\d{5,25}$/.test(wabaId) || !/^\d{5,25}$/.test(id) || token.length < 20) return apiError(422, "Send wabaId, phoneNumberId and accessToken from Meta");
  const limit = await checkLimit(String(user._id), "whatsappNumbers");
  if (!limit.allowed) return apiError(429, limit.message || "Limit reached");
  if (await User.exists({ $or: [{ whatsappPhoneNumberId: id }, { "whatsappNumbers.whatsappPhoneNumberId": id }] })) return apiError(409, "This WhatsApp number is already in an account");
  let phone: any;
  try { phone = ((await graphFetch(`${wabaId}/phone_numbers`, token, { query: { fields: "id,display_phone_number,verified_name", limit: "100" } })).data || []).find((p: any) => String(p.id) === id); } catch (e: any) { return apiError(422, `Meta says: ${e?.message || "the token does not work"}`); }
  if (!phone) return apiError(422, "This phoneNumberId is not in this wabaId");
  const first = !(user.whatsappNumbers || []).length;
  const number = { _id: new mongoose.Types.ObjectId(), name: text(b.name).slice(0, 80) || phone.verified_name || "WhatsApp", wabaId, whatsappPhoneNumberId: id, whatsappAccessToken: token, displayPhoneNumber: phone.display_phone_number || "", verifiedName: phone.verified_name || "", isActive: first, setupStatus: "READY" };
  const saved = await User.updateOne({ _id: user._id, "whatsappNumbers.whatsappPhoneNumberId": { $ne: id } }, { $push: { whatsappNumbers: number }, ...(first ? { $set: { wabaId, whatsappPhoneNumberId: id, whatsappAccessToken: token } } : {}) });
  if (!saved.modifiedCount) return apiError(409, "This WhatsApp number is already in an account");
  await incrementUsage(String(user._id), "whatsappNumbers");
  // So that messages from customers come in too
  await graphFetch(`${wabaId}/subscribed_apps`, token, { method: "POST" }).catch((e: any) => console.warn("[rest api] number not subscribed:", e?.message));
  return ok({ number: { id: String(number._id), phoneNumberId: id, name: number.name, displayNumber: number.displayPhoneNumber } });
}

/** The login of a customer on the dashboard someone built. Same brake on wrong passwords as at our own login. */
async function login(owner: any, b: any) {
  const name = text(b.name), password = String(b.password || "");
  if (!name || !password) return apiError(422, "name and password are needed");
  const user: any = await User.findOne({ name, resellerId: String(owner._id) }).select(`${FIELDS} password graceUntil twoFactor`).lean();
  // Not one of theirs: the same answer, and the brake of a stranger's account is left alone
  if (!user) return apiError(401, "The name or password is wrong");
  const wait = await lockedSeconds(name, "");
  if (wait) return apiError(429, `Too many wrong tries. Wait ${wait} seconds and try again.`);
  const check = await verifyPassword(user.password, password);
  if (!check.ok) { await recordFailure(name, ""); return apiError(401, "The name or password is wrong"); }
  await clearFailures(name);
  if (check.needsUpgrade) await User.updateOne({ _id: user._id }, { $set: { password: await hashPassword(password) } }).catch(() => {});
  if (user.twoFactor?.enabled) return apiError(403, "This customer uses a second code at login, so only our own login page works for them");
  if (user.accountStatus === "suspended") return apiError(403, "This customer is switched off");
  if (planOver(user)) return apiError(403, "The plan of this customer has ended");
  return ok({ customer: shown(user) });
}

export async function customers(req: Request, item: Endpoint, params: Record<string, string>, ownerId: string): Promise<Response> {
  const owner: any = await User.findById(ownerId);
  const scope = { kind: "reseller" as const, reseller: owner }, mine = { resellerId: String(owner._id) };
  const b: any = item.m === "GET" || item.m === "DELETE" ? {} : await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) return apiError(400, "Send a JSON object");
  try {
    if (item.path === "/customers/login") return await login(owner, b);
    if (item.path === "/customers") {
      if (item.m === "POST") {
        const made = await createUser(scope, { name: text(b.name), password: String(b.password || "") });
        return ok({ customer: shown(await User.findById(made._id).select(FIELDS).lean()) });
      }
      const q = new URL(req.url).searchParams, page = Math.max(1, Math.floor(Number(q.get("page"))) || 1), limit = Math.min(100, Math.max(1, Math.floor(Number(q.get("limit"))) || 50));
      const word = (q.get("q") || "").trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const find = { ...mine, ...(word ? { name: new RegExp(word, "i") } : {}) };
      const [list, total] = await Promise.all([User.find(find).select(FIELDS).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean<any[]>(), User.countDocuments(find)]);
      return ok({ customers: list.map(shown), total, page, pages: Math.max(1, Math.ceil(total / limit)), yourBalance: owner.balance || 0, mostCustomers: owner.maxResellerCustomers || 0 });
    }
    const user: any = mongoose.isValidObjectId(params.id) ? await User.findOne({ ...mine, _id: params.id }).select(FIELDS).lean() : null;
    if (!user) return apiError(404, "Customer not found");
    const userId = String(user._id);
    /** Only words named here are passed on, so nothing else of the account can be changed */
    const change = (body: object) => updateUser(scope, { ...body, userId });
    switch (`${item.m} ${item.path}`) {
      case "GET /customers/:id": return ok({ customer: more(user) });
      case "DELETE /customers/:id": await deleteUser(scope, userId); return ok({});
      case "POST /customers/:id/numbers": return await addNumber(user, b);
      case "PATCH /customers/:id": {
        if (b.status !== undefined && !["active", "suspended"].includes(b.status)) return apiError(422, "status must be active or suspended");
        const team = b.teamUsers === undefined ? null : Number(b.teamUsers);
        if (team !== null && (!Number.isInteger(team) || team < 0 || team > 1000)) return apiError(422, "teamUsers must be a number from 0 to 1000");
        if (b.name === undefined && b.password === undefined && b.status === undefined && team === null) return apiError(422, "Send name, password, teamUsers or status");
        if (b.name !== undefined || b.password !== undefined) await change({ action: "credentials", name: text(b.name), password: String(b.password || "") });
        if (team !== null) await change({ action: "tenancy", isTenant: user.isTenant || team > 0, maxSubUsers: team });
        if (b.status) await change(b.status === "suspended" ? { action: "suspend", suspendAccount: true, suspendReason: text(b.reason).slice(0, 200) } : { action: "reactivate", reactivateAccount: true });
        break;
      }
      case "PUT /customers/:id/prices": {
        const body = Object.fromEntries(["priceMarketing", "priceUtility", "priceAuthentication", "maxEnabledCountries", "enabledCountries"].filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
        if (!Object.keys(body).length) return apiError(422, "Send at least one price");
        await change({ action: "billing", ...body });
        break;
      }
      case "PUT /customers/:id/limits":
        if (!b.limits || typeof b.limits !== "object") return apiError(422, "limits is needed");
        await change({ action: "limits", limits: b.limits });
        break;
      case "PUT /customers/:id/plan":
        if (!/^(unlimited|[1-9]\d{0,2}(d|w|mo|y))$/.test(text(b.duration))) return apiError(422, "duration must be like 30d, 2w, 1mo, 1y or unlimited");
        await change({ action: "plan", activatePlan: true, planDuration: text(b.duration) });
        break;
      case "POST /customers/:id/recharge": {
        const amount = b.amount;
        if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 1 || amount > 10_000_000) return apiError(422, "amount must be a number of at least 1");
        await change({ action: "billing", rechargeAmount: amount });
        const [now, left]: any[] = await Promise.all([User.findById(userId).select("balance").lean(), User.findById(ownerId).select("balance").lean()]);
        return ok({ balance: now?.balance || 0, yourBalance: left?.balance || 0 });
      }
      default: return apiError(404, "This address does not exist.");
    }
    return ok({ customer: more(await User.findById(userId).select(FIELDS).lean()) });
  } catch (e: any) {
    if (e instanceof AdminUsersError) return apiError(e.status, e.message);
    throw e;
  }
}
