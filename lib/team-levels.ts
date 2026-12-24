/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The users of one team are a tree of any depth: main account → sub-user → its users → their users …
 * Everyone keeps parentTenantId = the main account's team key, so wallet, chats and numbers work as before. A user
 * added by another user has managerId = that user, and managerPath = everyone above it.
 *  - userSlots: how many users someone may have in their whole branch (0 = can't add users).
 *  - maxUserLevels / maxDeepUsers on the main account: the AllChat admin's limits for the depth of the tree and for
 *    the number of users below the main account's own sub-users.
 */
import User from "@/models/User";
import { LIMIT_RESOURCES } from "@/lib/limitResources";
import { effectiveSidebar } from "@/lib/sidebar-access";

/** A sub-user, at any level, who may have users of its own */
export const isManager = (u: any) => !!u?.parentTenantId && !u.isTenant && Number(u.userSlots) > 0;

/** 1 = directly under the main account, 2 = below that … */
export const levelOf = (u: any) => (u.isTenant ? 0 : (u.managerPath?.length || 0) + 1);

/** Can someone at this level still have users below them? */
export const canGoDeeper = (main: any, level: number) => !(Number(main?.maxUserLevels) > 0) || level < Number(main.maxUserLevels);

/** The users an account manages: everyone in the team for the main account, else everyone in its own branch. */
export const managedBy = (actor: any, teamKey: string) => (actor.isTenant ? { parentTenantId: teamKey } : { parentTenantId: teamKey, managerPath: String(actor._id) });

const unlimited = (l: any) => !l || l.period === "unlimited" || Number(l.max) === -1;
const uniq = (...lists: any[]) => [...new Set(lists.flatMap((l) => (Array.isArray(l) ? l : [])))] as string[];

/** Nobody can have more than the user who manages them. Changes `user`; returns true when something changed. */
export function capToManager(user: any, manager: any): boolean {
  const before = JSON.stringify([user.userSlots, user.limits, user.planExpiry, user.hideIntegrations, user.hiddenReportActions, user.tenantHiddenSidebarLinks, user.tenantRemovedSidebarLinks]);
  const limits: any = { ...(user.limits?.toObject?.() ?? user.limits ?? {}) };
  for (const key of LIMIT_RESOURCES as readonly string[]) {
    const top = manager.limits?.[key];
    if (unlimited(top)) continue;
    const own = limits[key];
    if (unlimited(own) || Number(own.max) > Number(top.max)) limits[key] = { max: Number(top.max), period: top.period };
  }
  user.limits = limits;
  user.userSlots = Math.min(Number(user.userSlots) || 0, Number(manager.userSlots) || 0);
  if (manager.planExpiry && (!user.planExpiry || new Date(user.planExpiry) > new Date(manager.planExpiry))) user.planExpiry = manager.planExpiry;
  if (manager.hideIntegrations) user.hideIntegrations = true;
  user.hiddenReportActions = uniq(user.hiddenReportActions, manager.hiddenReportActions);
  const top = effectiveSidebar(manager);
  const removed = uniq(user.tenantRemovedSidebarLinks, top.removedSidebarLinks);
  user.tenantRemovedSidebarLinks = removed;
  user.tenantHiddenSidebarLinks = uniq(user.tenantHiddenSidebarLinks, top.hiddenSidebarLinks).filter((l) => !removed.includes(l));
  for (const f of ["limits", "hiddenReportActions", "tenantRemovedSidebarLinks", "tenantHiddenSidebarLinks"]) user.markModified?.(f);
  return before !== JSON.stringify([user.userSlots, user.limits, user.planExpiry, user.hideIntegrations, user.hiddenReportActions, user.tenantHiddenSidebarLinks, user.tenantRemovedSidebarLinks]);
}

/** After a user got less: everyone in its branch gets less too. */
export async function capTeamOf(manager: any) {
  const users: any[] = await User.find({ managerId: String(manager._id) });
  for (const u of users) {
    if (!capToManager(u, manager)) continue;
    await u.save();
    await capTeamOf(u);
  }
}

/** How many users `actor` can still add: the smallest number left for the team, the admin's limit and everyone above. */
export async function freeSlots(main: any, actor: any, teamKey: string): Promise<number> {
  const left = [(main.maxSubUsers || 0) - (await User.countDocuments({ parentTenantId: teamKey }))];
  if (!actor.isTenant) {
    if (!canGoDeeper(main, levelOf(actor))) return 0;
    if (Number(main.maxDeepUsers) >= 0) left.push(Number(main.maxDeepUsers) - (await User.countDocuments({ parentTenantId: teamKey, managerId: { $ne: null } })));
    const above: any[] = await User.find({ _id: { $in: actor.managerPath || [] } }).select("userSlots").lean();
    for (const m of [actor, ...above]) left.push((m.userSlots || 0) - (await User.countDocuments({ parentTenantId: teamKey, managerPath: String(m._id) })));
  }
  return Math.max(0, Math.min(...left));
}

/** Users saved before managerPath existed were at most two levels deep. */
export async function fillPaths(teamKey: string) {
  const old: any[] = await User.find({ parentTenantId: teamKey, managerId: { $ne: null }, "managerPath.0": { $exists: false } }).select("managerId").lean();
  for (const u of old) await User.updateOne({ _id: u._id }, { $set: { managerPath: [String(u.managerId)] } });
}
