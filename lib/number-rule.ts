/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * May the users of a team use the same WhatsApp number as the account above them, or only their own?
 *   any     both are fine
 *   shared  only numbers given by the account above; they can't connect their own
 *   own     only numbers they connect themselves; nothing is shared with them
 * A rule on the main account counts for the whole team. A rule on a user counts for that user and everyone below.
 * The highest rule wins, so nobody lower in the tree can change it.
 */
import User from "@/models/User";
import { setShared, shareable } from "@/lib/shared-numbers";

export type NumberMode = "any" | "shared" | "own";
export const cleanMode = (v: unknown): NumberMode => (v === "shared" || v === "own" ? v : "any");

/** The rule for the last account in a chain from the main account down, and which account it comes from. */
export function ruleOf(chain: any[]): { mode: NumberMode; from: any | null } {
  const from = chain.find((a) => a && cleanMode(a.numberMode) !== "any") || null;
  return { mode: from ? cleanMode(from.numberMode) : "any", from };
}

const FIELDS = "name numberMode numberModeBy managerId managerPath isTenant tenantId parentTenantId";

/** Every account of a team by id, to look up rules without asking the database for each user. */
export async function teamRules(main: any, teamKey: string) {
  const users: any[] = await User.find({ parentTenantId: teamKey }).select(FIELDS).lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return (u: any) => ruleOf(u.isTenant ? [main] : [main, ...(u.managerPath || []).map((id: string) => byId.get(id)), byId.get(String(u._id)) || u]);
}

/** The rule for one account. Accounts outside a team have none. */
export async function ruleFor(user: any): Promise<{ mode: NumberMode; from: any | null }> {
  if (!user?.parentTenantId) return { mode: "any", from: null };
  const main: any = await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select(FIELDS).lean();
  return main ? (await teamRules(main, String(user.parentTenantId)))(user) : { mode: "any", from: null };
}

/** Set in the admin or reseller panel, so the team itself can't change it */
export const setFromPanel = (u: any) => !!u?.numberModeBy && cleanMode(u.numberMode) !== "any";

export const CANT_CONNECT = "You use the number your main account gave you, so you can't connect your own. Ask them if you need one.";

/**
 * After a rule changed on `account`: users who must use their own number lose shared ones, and users who must share
 * but have no number get the ones of the account above. Numbers someone connected are never removed.
 */
export async function applyRule(account: any) {
  const isMain = !!account.isTenant;
  const teamKey = String(isMain ? account.tenantId : account.parentTenantId);
  const main: any = isMain ? account : await User.findOne({ tenantId: teamKey, isTenant: true });
  if (!main) return;
  const ruleBy = await teamRules(main, teamKey);
  const all: any[] = await User.find({ parentTenantId: teamKey });
  const id = String(account._id);
  const byId = new Map(all.map((u) => [String(u._id), u]));
  // From the top down, so a user can pass on what it just got
  const mine = all.filter((u) => isMain || String(u._id) === id || (u.managerPath || []).includes(id)).sort((a, b) => (a.managerPath?.length || 0) - (b.managerPath?.length || 0));
  for (const u of mine) {
    const above = (u.managerId && byId.get(String(u.managerId))) || main;
    if (giveByRule(above, u, ruleBy(u).mode)) await u.save();
  }
}

/** Makes one user's numbers fit the rule. Returns true when something changed. */
export function giveByRule(above: any, user: any, mode: NumberMode): boolean {
  const list: any[] = user.whatsappNumbers || [];
  if (mode === "own" && list.some((n) => n.sharedFrom)) {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].sharedFrom) list.splice(i, 1);
    setShared(above, user, []);
    return true;
  }
  if (mode === "shared" && !list.length) {
    const ids = shareable(above).map((n) => n.id);
    if (!ids.length) return false;
    setShared(above, user, ids);
    return true;
  }
  return false;
}
