/* eslint-disable @typescript-eslint/no-explicit-any */
/** Who takes care of a chat. One person for each customer and account (models/ChatTransfer). */
import ChatPresence from "@/models/ChatPresence";
import ChatSetting from "@/models/ChatSetting";
import ChatTransfer from "@/models/ChatTransfer";
import { nextNumber } from "@/models/Counter";
import User from "@/models/User";
import { keyOfOwner } from "@/lib/account-key";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { chatOptions } from "@/lib/stop-words";
import type { NumberOwner } from "@/lib/number-owners";

export type Member = { id: string; name: string; main: boolean };
/** Everyone in the team who can sign in, the main account first. */
export async function teamOf(key: string): Promise<Member[]> {
  const or: any[] = [{ tenantId: key, isTenant: true }, { parentTenantId: key }];
  if (/^[a-f\d]{24}$/i.test(key)) or.push({ _id: key });
  const list: any[] = await User.find({ $or: or, accountStatus: { $ne: "suspended" } }).select("name isTenant parentTenantId").sort({ createdAt: 1 }).lean();
  return list.map((u) => ({ id: String(u._id), name: u.name || "Team member", main: !u.parentTenantId })).sort((a, b) => Number(b.main) - Number(a.main));
}

/** Gives chats to one person, or to nobody (""). Only people of this team. */
export async function assignChats(key: string, phones: string[], to: string, by: string): Promise<string> {
  if (!to) { await ChatTransfer.deleteMany({ tenantId: key, phone: { $in: phones } }); return ""; }
  const person = (await teamOf(key)).find((m) => m.id === to);
  if (!person) throw new Error("This person is not in your team.");
  await ChatTransfer.bulkWrite(phones.map((phone) => ({ updateOne: { filter: { tenantId: key, phone }, update: { $set: { transferredTo: to, transferredBy: by, transferredAt: new Date() } }, upsert: true } })) as any, { ordered: false });
  return person.name;
}

const ONLINE = 90_000;

/** A customer wrote: a chat without a person goes to the next one. Returns who got it. */
export async function shareChat(owners: NumberOwner[], from: unknown): Promise<string | null> {
  const phone = String(from || "").replace(/\D/g, ""), number = owners[0].phoneNumberId;
  for (const key of [...new Set(owners.map(keyOfOwner))]) {
    const opt = await chatOptions(key);
    if (!opt.shareOn) continue;
    const team = await teamOf(key), has: any = await ChatTransfer.findOne({ tenantId: key, phone }).select("transferredTo").lean();
    if (has && team.some((m) => m.id === String(has.transferredTo))) {
      if (!opt.shareAgain) return null;
      // It was finished: the first new message (and only that one) looks for the next person
      const again = await ChatSetting.updateOne({ phoneNumberId: number, phone, doneAt: { $ne: null } }, { $set: { doneAt: null } });
      if (!again.modifiedCount) return null;
    }
    const main = team.find((m) => m.main), limitUser = main?.id || String(owners.find((o) => keyOfOwner(o) === key)!.userId);
    if (!(await checkLimit(limitUser, "autoShare")).allowed) return null;
    let who = opt.shareTo?.length ? team.filter((m) => opt.shareTo.includes(m.id)) : team.filter((m) => !m.main || team.length === 1);
    if (opt.shareOnline && who.length) {
      const here = new Set((await ChatPresence.find({ _id: { $in: who.map((m) => m.id) }, at: { $gt: new Date(Date.now() - ONLINE) } }).select("_id").lean()).map((p: any) => String(p._id)));
      who = who.filter((m) => here.has(m.id));
    }
    // Nobody is there: the chat stays free and is shared with the next message
    if (!who.length) return null;
    const next = opt.shareMode === "least" ? await leastBusy(key, who) : who[(await nextNumber(`share:${key}`)) % who.length];
    try {
      if (has) await ChatTransfer.updateOne({ _id: has._id }, { $set: { transferredTo: next.id, transferredBy: limitUser, transferredAt: new Date() } });
      else await ChatTransfer.create({ tenantId: key, phone, transferredTo: next.id, transferredBy: limitUser });
    } catch (e: any) {
      if (e?.code === 11000) return null; // two messages at once: already given
      throw e;
    }
    await incrementUsage(limitUser, "autoShare");
    return next.id;
  }
  return null;
}

async function leastBusy(key: string, who: Member[]): Promise<Member> {
  const given: any[] = await ChatTransfer.find({ tenantId: key, transferredTo: { $in: who.map((m) => m.id) }, transferredAt: { $gt: new Date(Date.now() - 14 * 86400_000) } }).select("phone transferredTo").limit(5000).lean();
  const done = new Set((await ChatSetting.find({ phone: { $in: given.map((g) => g.phone) }, doneAt: { $ne: null } }).select("phone").lean()).map((d: any) => d.phone));
  const open = (m: Member) => given.filter((g) => String(g.transferredTo) === m.id && !done.has(g.phone)).length;
  return who.map((m) => ({ m, n: open(m) })).sort((a, b) => a.n - b.n)[0].m;
}
