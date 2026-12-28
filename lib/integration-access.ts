/* eslint-disable @typescript-eslint/no-explicit-any */
// Is an integration app blocked for this account? (Admin Panel → Integrations → Apps.)
// A sub-user is also blocked from anything blocked for its tenant (main account).
import { connectDB } from "./mongodb";
import User from "../models/User";

const cache = new Map<string, { at: number; set: Set<string> }>();

/** Every app id blocked for this user (own list + its tenant's). Cached for 30 seconds. */
export async function blockedApps(userId: string): Promise<Set<string>> {
  const key = String(userId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.set;
  await connectDB();
  const u: any = await User.findById(key).select("disabledIntegrations parentTenantId restApi").lean().catch(() => null);
  const set = new Set<string>(Array.isArray(u?.disabledIntegrations) ? u.disabledIntegrations : []);
  let restApi = u?.restApi === true;
  if (u?.parentTenantId) {
    const parent: any =
      (await User.findOne({ tenantId: u.parentTenantId, isTenant: true }).select("disabledIntegrations restApi").lean().catch(() => null)) ||
      (await User.findOne({ tenantId: u.parentTenantId }).select("disabledIntegrations restApi").lean().catch(() => null));
    for (const a of parent?.disabledIntegrations || []) set.add(a);
    if (parent?.restApi === true) restApi = true;
  }
  // Hidden for everyone except the customers the admin chose
  if (restApi) set.delete("rest-api");
  else set.add("rest-api");
  cache.set(key, { at: Date.now(), set });
  return set;
}

export async function isAppBlocked(userId: string, appId: string) {
  return (await blockedApps(userId)).has(appId);
}

export class AppBlockedError extends Error {
  status = 403;
  constructor(name: string) {
    super(`${name} isn't available on your plan. Contact your admin to turn it on.`);
  }
}

/** Throw a 403 error when the app is blocked. */
export async function requireApp(userId: string, appId: string, name: string) {
  if (await isAppBlocked(userId, appId)) throw new AppBlockedError(name);
}

/** Forget cached lists after the admin changes them. */
export function clearBlockedAppsCache(userId?: string) {
  if (userId) cache.delete(String(userId));
  else cache.clear();
}
