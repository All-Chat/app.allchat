/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * A main account gives its own WhatsApp numbers to its team users, without a new embedded signup. The team user gets
 * a copy of the number marked with `sharedFrom` (the main account's user id); lib/number-owners.ts then delivers
 * messages to both dashboards. Only the one who shared a number can change it or take it away. A sub-user with users
 * of its own (lib/team-levels.ts) can pass its numbers on to them in the same way.
 */
import User from "@/models/User";

/** What a shared copy takes over from the main account's number */
const COPIED = ["name", "wabaId", "whatsappPhoneNumberId", "whatsappAccessToken", "displayPhoneNumber", "verifiedName", "phoneStatus", "businessId", "creditLineStatus", "subscriptionStatus", "registrationStatus"] as const;

const usable = (owner: any): any[] => (owner?.whatsappNumbers || []).filter((n: any) => n.whatsappPhoneNumberId && n.whatsappAccessToken);
const copyOf = (n: any) => Object.fromEntries(COPIED.map((k) => [k, n[k] ?? null]).filter(([, v]) => v !== null));

/** The main account's numbers as the team page lists them (no tokens). */
export const shareable = (owner: any) =>
  usable(owner).map((n) => ({ id: String(n.whatsappPhoneNumberId), name: n.name || "WhatsApp number", phone: n.displayPhoneNumber && n.displayPhoneNumber !== "Unknown" ? n.displayPhoneNumber : "" }));

export const sharedIds = (member: any, ownerId: unknown): string[] => (member?.whatsappNumbers || []).filter((n: any) => n.sharedFrom === String(ownerId)).map((n: any) => String(n.whatsappPhoneNumberId));

/** Sets which of the main account's numbers this user has. Their own numbers are never touched. Call save() after it. */
export function setShared(owner: any, member: any, wanted: string[]) {
  const ownerId = String(owner._id);
  const give = usable(owner).filter((n) => wanted.includes(String(n.whatsappPhoneNumberId)));
  const ids = new Set(give.map((n) => String(n.whatsappPhoneNumberId)));
  const list: any[] = member.whatsappNumbers;

  for (let i = list.length - 1; i >= 0; i--) if (list[i].sharedFrom === ownerId && !ids.has(String(list[i].whatsappPhoneNumberId))) list.splice(i, 1);
  for (const n of give) {
    const has = list.find((x) => String(x.whatsappPhoneNumberId) === String(n.whatsappPhoneNumberId));
    if (!has) list.push({ ...copyOf(n), source: "shared", sharedFrom: ownerId, setupStatus: "READY", isActive: false, addedAt: new Date() });
    else if (has.sharedFrom === ownerId) Object.assign(has, copyOf(n));
  }
  // Exactly one active number, repeated in the account's own fields
  const active = list.find((n) => n.isActive) || list[0] || null;
  for (const n of list) n.isActive = n === active;
  member.wabaId = active?.wabaId || null;
  member.whatsappPhoneNumberId = active?.whatsappPhoneNumberId || null;
  member.whatsappAccessToken = active?.whatsappAccessToken || null;
}

/** After the main account's numbers changed: give its team the new token, or take a deleted number away. */
export async function refreshShared(ownerId: unknown) {
  const id = String(ownerId);
  const members: any[] = await User.find({ "whatsappNumbers.sharedFrom": id });
  if (!members.length) return;
  const owner: any = await User.findById(id).lean();
  if (!owner) return;
  for (const m of members) {
    setShared(owner, m, sharedIds(m, id));
    await m.save();
    await refreshShared(m._id); // and the users this one shares with
  }
}

/** A user in the middle of the tree is deleted: the users directly below move up one place, with everyone below them. */
export async function handOverTeam(deleted: { _id: unknown; parentTenantId?: string; managerId?: string | null }) {
  const id = String(deleted._id);
  const above: any = deleted.managerId ? await User.findById(deleted.managerId).lean() : await User.findOne({ tenantId: deleted.parentTenantId, isTenant: true }).lean();
  const users: any[] = await User.find({ managerId: id });
  for (const u of users) {
    const had = sharedIds(u, id);
    for (let i = u.whatsappNumbers.length - 1; i >= 0; i--) if (u.whatsappNumbers[i].sharedFrom === id) u.whatsappNumbers.splice(i, 1);
    // They keep the numbers that the account above has too
    if (had.length) setShared(above || { _id: id }, u, [...sharedIds(u, above?._id), ...had]);
    u.managerId = deleted.managerId || null;
    await u.save();
    if (had.length) await refreshShared(u._id);
  }
  await User.updateMany({ managerPath: id }, { $pull: { managerPath: id } });
}
