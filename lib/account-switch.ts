/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Dashboard switching: open another account's dashboard and come back, without
 * logging out or typing its password or two-factor code.
 *   - a tenant (main account) -> its own sub-users
 *   - the AllChat admin (with two-factor authentication on) -> any account
 *   - a reseller -> its own customers and their sub-users
 * Sub-users never get this. The check always uses the account that really
 * logged in (token.originalId), which only the server can set.
 */
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { canAccessUser } from "@/lib/admin-users";

/** The tenant key sub-users point at with parentTenantId. */
const tenantKey = (u: any) => String(u.tenantId || u._id);

/** Accounts the logged-in user may switch to: itself first, then its sub-users. Empty for sub-users. */
export async function switchableAccounts(originId: string) {
  await connectDB();
  const origin: any = await User.findById(originId).select("name isTenant tenantId").lean();
  if (!origin?.isTenant) return { origin, accounts: [] as any[] };
  const subs: any[] = await User.find({ parentTenantId: tenantKey(origin) })
    .select("name accountStatus whatsappNumbers whatsappPhoneNumberId")
    .sort({ name: 1 })
    .lean();
  const accounts = [
    { id: String(origin._id), name: origin.name, main: true, suspended: false, numbers: 0 },
    ...subs.map((s) => ({
      id: String(s._id),
      name: s.name,
      main: false,
      suspended: s.accountStatus === "suspended",
      numbers: (s.whatsappNumbers || []).length || (s.whatsappPhoneNumberId ? 1 : 0),
    })),
  ];
  return { origin, accounts };
}

/** The user to switch to, or null when the logged-in account may not open it. */
export async function resolveSwitchTarget(originId: string, targetId: string) {
  await connectDB();
  if (!originId || !targetId) return null;
  const origin: any = await User.findById(originId).lean();
  if (!origin) return null;
  if (String(origin._id) === String(targetId)) return origin; // back to the main account

  // AllChat admin: any account (needs its own two-factor authentication on)
  if (isPlatformAdmin(origin.name)) {
    if (!origin.twoFactor?.enabled || origin.accountStatus === "suspended") return null;
    return (await User.findById(targetId).lean().catch(() => null)) || null;
  }

  // Reseller: its own customers and their sub-users
  if (origin.isReseller && origin.accountStatus !== "suspended" && (await canAccessUser({ kind: "reseller", reseller: origin }, String(targetId)))) {
    return (await User.findById(targetId).lean().catch(() => null)) || null;
  }

  if (!origin.isTenant) return null;
  const target: any = await User.findById(targetId).lean();
  if (!target || String(target.parentTenantId || "") !== tenantKey(origin)) return null;
  if (target.accountStatus === "suspended") return null;
  return target;
}

/** Session fields for a user (same as at login). */
export async function sessionFieldsFor(user: any) {
  let parentTenantName = null;
  if (user.parentTenantId) {
    const parent: any = await User.findOne({ tenantId: user.parentTenantId }).select("name").lean();
    if (parent) parentTenantName = parent.name;
  }
  return {
    id: String(user._id),
    name: user.name,
    isTenant: user.isTenant,
    tenantId: user.tenantId,
    parentTenantId: user.parentTenantId,
    parentTenantName,
  };
}
