/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server check for the AllChat admin panel and Reseller Reports. All must be true:
 *   - the account that really logged in is an AllChat platform admin (lib/platform-admin.ts);
 *     a dashboard the admin switched into doesn't count
 *   - that account has two-factor authentication turned on
 *   - the login is less than 12 hours old
 *   - the admin panel password was typed in this browser (lib/admin-password.ts)
 * There is no admin key any more.
 */
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { unlockedFor, UNLOCK_COOKIE } from "@/lib/admin-password";

export const ADMIN_LOGIN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type AdminAccess = "ok" | "denied" | "2fa" | "relogin" | "password";

/** Everything except the panel password, and who the admin is */
export async function adminIdentity(): Promise<{ access: AdminAccess; id: string }> {
  const session: any = await getServerSession(authOptions).catch(() => null);
  const u = session?.user;
  if (!u?.id) return { access: "denied", id: "" };
  const id = String(u.originalId || u.id);
  const switchedAway = !!u.originalId && String(u.originalId) !== String(u.id);
  if (switchedAway || !isPlatformAdmin(u.originalName || u.name)) return { access: "denied", id };

  await connectDB();
  const me: any = await User.findById(u.originalId || u.id).select("twoFactor.enabled accountStatus").lean();
  if (!me || me.accountStatus === "suspended") return { access: "denied", id };
  if (!me.twoFactor?.enabled) return { access: "2fa", id };

  const loginAt = Number(u.loginAt) || 0;
  if (!loginAt || Date.now() - loginAt > ADMIN_LOGIN_MAX_AGE_MS) return { access: "relogin", id };
  return { access: "ok", id };
}

export async function adminAccess(): Promise<AdminAccess> {
  const { access, id } = await adminIdentity();
  if (access !== "ok") return access;
  return unlockedFor((await cookies()).get(UNLOCK_COOKIE)?.value, id) ? "ok" : "password";
}

export async function isAdminRequest(): Promise<boolean> {
  return (await adminAccess()) === "ok";
}

/** 403 body that tells the page what's missing. */
export function adminDenied(access: AdminAccess) {
  const message =
    access === "2fa"
      ? "Turn on two-factor authentication in Settings → Security to open the Admin Panel."
      : access === "relogin"
        ? "For security, log in again to open the Admin Panel (admin logins last 12 hours)."
        : access === "password"
          ? "Enter the admin panel password again: reload this page."
          : "Only the AllChat admin account can do this.";
  return { success: false, code: access, message };
}
