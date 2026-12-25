/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * One WhatsApp number can be in several dashboards, and one dashboard can have several numbers.
 *  - numberOwners(): every dashboard a number's messages go to, the one that added it first at the start.
 *  - coOwned() / chatMatch(): what a team may read of a shared number, also when another dashboard saved it.
 * A dashboard that added the number later only counts when its own access token really works for the number, so
 * nobody can read someone else's chats by typing their Phone Number ID.
 */
import { createHash } from "crypto";
import mongoose from "mongoose";
import { Cache } from "@/lib/queue";
import Order from "@/models/Order";
import Product from "@/models/Product";
import Session from "@/models/Session";
import StoreOrder from "@/models/StoreOrder";
import User from "@/models/User";

export type NumberOwner = { userId: mongoose.Types.ObjectId; tenantId: string | null; name: string; phoneNumberId: string; accessToken: string; wabaId: string };

const FIELDS = "name isTenant tenantId parentTenantId whatsappPhoneNumberId whatsappAccessToken wabaId whatsappNumbers";
const DAY = 24 * 3600_000;

/** Asks Meta if a token may use a number. A yes is kept for a week, a no for 10 minutes, no answer is not kept. */
async function tokenWorks(phoneNumberId: string, token: string): Promise<boolean> {
  const key = `num-access:${phoneNumberId}:${createHash("sha256").update(token).digest("hex").slice(0, 24)}`;
  const saved: any = await Cache.findOne({ key, expireAt: { $gt: new Date() } }).lean();
  if (saved) return saved.value === "1";
  let ok: boolean;
  try {
    const r = await fetch(`https://graph.facebook.com/v24.0/${encodeURIComponent(phoneNumberId)}?fields=id`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (r.status >= 500 || r.status === 429) return false;
    ok = r.ok && String((await r.json())?.id || "") === phoneNumberId;
  } catch {
    return false;
  }
  await Cache.updateOne({ key }, { $set: { value: ok ? "1" : "0", expireAt: new Date(Date.now() + (ok ? 7 * DAY : 600_000)) } }, { upsert: true }).catch(() => {});
  return ok;
}

export async function numberOwners(phoneNumberId: string): Promise<NumberOwner[]> {
  const id = String(phoneNumberId || "").trim();
  if (!id) return [];
  const users: any[] = await User.find({ $or: [{ whatsappPhoneNumberId: id }, { "whatsappNumbers.whatsappPhoneNumberId": id }] }).select(FIELDS).lean();
  const found = users
    .map((user) => {
      const listed = user.whatsappNumbers?.find((n: any) => n.whatsappPhoneNumberId === id && n.whatsappAccessToken);
      const own = listed || (user.whatsappPhoneNumberId === id && user.whatsappAccessToken ? { whatsappAccessToken: user.whatsappAccessToken, wabaId: user.wabaId, name: "Default" } : null);
      if (!own) return null;
      return {
        added: listed?.addedAt ? new Date(listed.addedAt).getTime() : listed ? 0 : Number.MAX_SAFE_INTEGER,
        owner: {
          userId: user._id,
          tenantId: user.isTenant ? String(user.tenantId || user._id) : user.parentTenantId ? String(user.parentTenantId) : null,
          name: own.name || user.name || "Unknown",
          phoneNumberId: id,
          accessToken: own.whatsappAccessToken,
          wabaId: own.wabaId,
        } as NumberOwner,
      };
    })
    .filter((x) => !!x)
    .sort((a, b) => a.added - b.added)
    .map((x) => x.owner);
  if (found.length < 2) return found;
  const [first, ...others] = found;
  const allowed = await Promise.all(others.map((o) => o.accessToken === first.accessToken || tokenWorks(id, o.accessToken)));
  return [first, ...others.filter((_, i) => allowed[i])];
}

// ------------------------------ Who answers ------------------------------

/** A customer gets one answer, not one per dashboard. The owners in the order they may answer this message. */
export async function ownersInTurn(phone: string, buttonPayload: string | null, owners: NumberOwner[]): Promise<NumberOwner[]> {
  if (owners.length < 2) return owners;
  const only = (userId: unknown) => owners.filter((o) => String(o.userId) === String(userId));
  // A button under an order message belongs to the dashboard that has the order
  const orderId = String(buttonPayload || "").match(/^ORDER_(?:COD|PAY):([a-f\d]{24})$/i)?.[1];
  if (orderId) {
    const o: any = await Order.findById(orderId).select("userId").lean();
    if (o && only(o.userId).length) return only(o.userId);
  }
  const storeOrderId = String(buttonPayload || "").match(/:([a-f\d]{24})$/i)?.[1];
  if (storeOrderId) {
    const o: any = await StoreOrder.findById(storeOrderId).select("userId").lean();
    if (o && only(o.userId).length) return only(o.userId);
  }
  // The dashboard already in the middle of a form or workflow with this person goes first
  const s: any = await Session.findOne({ phone }).select("userId").lean();
  const first = s ? only(s.userId) : [];
  return first.length ? [...first, ...owners.filter((o) => !first.includes(o))] : owners;
}

/** A cart order belongs to the dashboard whose products are in it. The others see it too (lib/number-owners coOwned). */
export async function cartOwner(msg: any, owners: NumberOwner[]): Promise<NumberOwner> {
  if (owners.length < 2) return owners[0];
  const ids = (msg?.order?.product_items || []).map((i: any) => String(i.product_retailer_id || "")).filter((x: string) => mongoose.Types.ObjectId.isValid(x));
  const p: any = ids.length ? await Product.findOne({ _id: { $in: ids }, userId: { $in: owners.map((o) => o.userId) } }).select("userId").lean() : null;
  return (p && owners.find((o) => String(o.userId) === String(p.userId))) || owners[0];
}

// ------------------------------ Reading ------------------------------

/** Filters for what other dashboards saved on the numbers this team shares with them. [] when nothing is shared. */
export async function coOwned(teamIds: unknown[], only?: string): Promise<Record<string, any>[]> {
  const team = new Set(teamIds.map(String));
  const users: any[] = await User.find({ _id: { $in: [...team] } }).select("whatsappPhoneNumberId whatsappNumbers.whatsappPhoneNumberId").lean();
  const mine = [...new Set(users.flatMap((u) => [u.whatsappPhoneNumberId, ...(u.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId)]).filter(Boolean).map(String))].filter((id) => !only || id === only);
  if (!mine.length) return [];
  // Most numbers are in one dashboard: find the shared ones with one question
  const others: any[] = await User.find({ _id: { $nin: [...team] }, $or: [{ whatsappPhoneNumberId: { $in: mine } }, { "whatsappNumbers.whatsappPhoneNumberId": { $in: mine } }] }).select("whatsappPhoneNumberId whatsappNumbers.whatsappPhoneNumberId").lean();
  const taken = new Set(others.flatMap((u) => [u.whatsappPhoneNumberId, ...(u.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId)]));
  const out = await Promise.all(
    mine.filter((id) => taken.has(id)).map(async (id) => {
      const owners = await numberOwners(id);
      if (!owners.some((o) => team.has(String(o.userId)))) return null;
      const rest = owners.filter((o) => !team.has(String(o.userId))).map((o) => o.userId);
      return rest.length ? { whatsappPhoneNumberId: id, userId: { $in: rest } } : null;
    })
  );
  return out.filter((x) => !!x);
}

/**
 * The team's numbers whose data it may see. Someone can type any Phone Number ID in Settings: when another account has
 * that number too, this team's own access token must really work for it.
 */
export async function ownNumbers(scope: { userIds: unknown[]; numbers: { phoneNumberId: string }[] }): Promise<string[]> {
  const ids = scope.numbers.map((n) => n.phoneNumberId), team = new Set(scope.userIds.map(String));
  if (!ids.length) return [];
  const others: any[] = await User.find({ _id: { $nin: [...team] }, $or: [{ whatsappPhoneNumberId: { $in: ids } }, { "whatsappNumbers.whatsappPhoneNumberId": { $in: ids } }] }).select("whatsappPhoneNumberId whatsappNumbers.whatsappPhoneNumberId").lean();
  const shared = new Set(others.flatMap((u) => [u.whatsappPhoneNumberId, ...(u.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId)]));
  const ok = await Promise.all(ids.map(async (id) => !shared.has(id) || (await numberOwners(id)).some((o) => team.has(String(o.userId)))));
  return ids.filter((_, i) => ok[i]);
}

/** Messages Live Chat may show: the team's own, and those other dashboards saved on a shared number. */
export async function chatMatch(targetIds: unknown[], teamIds: unknown[], number: string): Promise<Record<string, any>> {
  const all = !number || number === "all";
  const own = { userId: { $in: targetIds }, ...(all ? {} : { whatsappPhoneNumberId: { $in: [null, "", number] } }) };
  return { $or: [own, ...(all ? [] : [{ userId: { $in: teamIds }, whatsappPhoneNumberId: number }]), ...(await coOwned(teamIds, all ? undefined : number))] };
}

/** The orders a user may see: their own, and those on a number they share. */
export async function orderMatch(userId: string): Promise<Record<string, any>> {
  return { $or: [{ userId: new mongoose.Types.ObjectId(userId) }, ...(await coOwned([userId]))] };
}
