/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Bring a number from another WhatsApp provider into AllChat (Admin Panel → Number Setup).
 * Meta ended the old "migrate" request in September 2026: the number stays in the customer's WhatsApp account, and the
 * customer shares that account with our business. This finds the shared numbers and puts one in an AllChat account.
 * developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution
 */
import mongoose from "mongoose";
import User from "@/models/User";
import { graphFetch } from "@/lib/commerce";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { allchatAppId } from "@/lib/meta-app";

export type FoundNumber = { wabaId: string; wabaName: string; phoneNumberId: string; phone: string; name: string; status: string; userName: string };
export class MoveError extends Error {}

const id = (v: unknown) => /^\d{5,25}$/.test(String(v ?? "").trim());
function checked(token: unknown, businessId: unknown) {
  const t = String(token ?? "").trim(), b = String(businessId ?? "").trim();
  if (t.length < 20 || /\s/.test(t)) throw new MoveError("Paste the access token.");
  if (!id(b)) throw new MoveError("The Business ID has only digits.");
  return [t, b] as const;
}
const meta = async (path: string, token: string, query: Record<string, string>) => {
  try {
    return await graphFetch(path, token, { query });
  } catch (e: any) {
    throw new MoveError(`Meta says: ${e?.message || "the token does not work"}`);
  }
};
/** All pages of a list; shortcut: at most 1,000 entries, raise when a business has more accounts */
async function all(path: string, token: string, fields: string) {
  const out: any[] = [];
  let after = "";
  for (let i = 0; i < 10; i++) {
    const d = await meta(path, token, { fields, limit: "100", ...(after ? { after } : {}) });
    out.push(...(d?.data || []));
    after = d?.paging?.next ? d.paging.cursors?.after || "" : "";
    if (!after) break;
  }
  return out;
}
const taken = (ids: string[]) => ({ $or: [{ whatsappPhoneNumberId: { $in: ids } }, { "whatsappNumbers.whatsappPhoneNumberId": { $in: ids } }] });

/** Only our own app's token brings the customer's messages to AllChat */
async function checkToken(token: string) {
  const app = await meta("app", token, { fields: "id,name" });
  if (allchatAppId() && String(app?.id) !== allchatAppId()) throw new MoveError(`This token was made by another Meta app (${app?.name || app?.id}). Make it with the AllChat app, otherwise messages don't come to AllChat.`);
}

export async function findNumbers(tokenIn: unknown, businessIn: unknown): Promise<FoundNumber[]> {
  const [token, businessId] = checked(tokenIn, businessIn);
  await checkToken(token);
  const lists = await Promise.allSettled([all(`${businessId}/client_whatsapp_business_accounts`, token, "id,name"), all(`${businessId}/owned_whatsapp_business_accounts`, token, "id,name")]);
  if (lists.every((l) => l.status === "rejected")) throw (lists[0] as PromiseRejectedResult).reason;
  const wabas = [...new Map(lists.flatMap((l) => (l.status === "fulfilled" ? l.value : [])).map((w) => [String(w.id), w])).values()];
  const found: FoundNumber[] = [];
  for (let i = 0; i < wabas.length; i += 10) {
    const part = await Promise.allSettled(
      wabas.slice(i, i + 10).map(async (w) =>
        (await all(`${w.id}/phone_numbers`, token, "id,display_phone_number,verified_name,status")).map((p) => ({
          wabaId: String(w.id), wabaName: w.name || "", phoneNumberId: String(p.id), phone: p.display_phone_number || "", name: p.verified_name || "", status: p.status || "", userName: "",
        })),
      ),
    );
    found.push(...part.flatMap((p) => (p.status === "fulfilled" ? p.value : [])));
  }
  const users: any[] = await User.find(taken(found.map((n) => n.phoneNumberId))).select("name whatsappPhoneNumberId whatsappNumbers.whatsappPhoneNumberId").lean();
  for (const u of users) {
    const ids = [u.whatsappPhoneNumberId, ...(u.whatsappNumbers || []).map((n: any) => n.whatsappPhoneNumberId)];
    for (const n of found) if (!n.userName && ids.includes(n.phoneNumberId)) n.userName = u.name;
  }
  return found.sort((a, b) => Number(!!a.userName) - Number(!!b.userName));
}

/** Asks Meta again, so nobody can add a number that was not shared with us. Call before a new user is made. */
export async function checkMove(b: any) {
  const [token, businessId] = checked(b.token, b.businessId);
  if (!id(b.wabaId) || !id(b.phoneNumberId)) throw new MoveError("Choose a number.");
  const wabaId = String(b.wabaId), phoneNumberId = String(b.phoneNumberId);
  await checkToken(token);
  const phone = (await all(`${wabaId}/phone_numbers`, token, "id,display_phone_number,verified_name,status")).find((p) => String(p.id) === phoneNumberId);
  if (!phone) throw new MoveError("This number is not in that WhatsApp account any more. Search again.");
  if (await User.exists(taken([phoneNumberId]))) throw new MoveError("This number is already in an AllChat account.");
  return { token, businessId, wabaId, phoneNumberId, phone };
}

export async function giveNumber(userId: string, m: Awaited<ReturnType<typeof checkMove>>) {
  const user: any = await User.findById(userId).select("name whatsappNumbers._id").lean();
  if (!user) throw new MoveError("User not found.");
  const limit = await checkLimit(userId, "whatsappNumbers");
  if (!limit.allowed) throw new MoveError(`${user.name} can't have one more number. Raise the limit in Users first.`);
  const first = !user.whatsappNumbers?.length;
  const PENDING = { creditLineStatus: "PENDING", subscriptionStatus: "PENDING", registrationStatus: "PENDING", pinbotEmbeddedDetailStatus: "PENDING" };
  const number = {
    _id: new mongoose.Types.ObjectId(), name: m.phone.verified_name || "WhatsApp", wabaId: m.wabaId, whatsappPhoneNumberId: m.phoneNumberId, whatsappAccessToken: m.token,
    displayPhoneNumber: m.phone.display_phone_number || "", verifiedName: m.phone.verified_name || "", phoneStatus: m.phone.status || "", isActive: first, source: "admin_move", addedAt: new Date(),
    // No businessId: it must be the customer's business, and Number Setup asks Meta for that
    setupStatus: "PROCESSING", autoSetup: false, setupStartedAt: new Date(), ...PENDING,
  };
  const saved = await User.updateOne(
    { _id: userId, "whatsappNumbers.whatsappPhoneNumberId": { $ne: m.phoneNumberId } },
    { $push: { whatsappNumbers: number }, ...(first ? { $set: { wabaId: m.wabaId, whatsappPhoneNumberId: m.phoneNumberId, whatsappAccessToken: m.token } } : {}) },
  );
  if (!saved.modifiedCount) throw new MoveError("This number is already in an AllChat account.");
  await incrementUsage(userId, "whatsappNumbers");
  return { numberId: String(number._id), userName: user.name as string };
}
