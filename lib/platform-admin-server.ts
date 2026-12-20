/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server check for the AllChat admin panel: the account that really logged in must be
 * an AllChat platform admin (see lib/platform-admin.ts). A dashboard the admin switched
 * into doesn't count. There is no admin key any more.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";

export async function isAdminRequest(): Promise<boolean> {
  const session: any = await getServerSession(authOptions).catch(() => null);
  const u = session?.user;
  if (!u?.id) return false;
  const switchedAway = !!u.originalId && String(u.originalId) !== String(u.id);
  return !switchedAway && isPlatformAdmin(u.originalName || u.name);
}
