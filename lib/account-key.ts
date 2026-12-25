/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * One key for a whole team: things like short links, loyalty points and chat options belong to the account, not to
 * one login. It is the same value as ChatScope.tenantId, and as NumberOwner.tenantId when that is set.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";

export const keyOfUser = (u: any) => (u?.isTenant ? String(u.tenantId || u._id) : String(u?.parentTenantId || u?._id));
export const keyOfOwner = (o: { tenantId: string | null; userId: unknown }) => o.tenantId || String(o.userId);

export async function accountKey(userId: unknown): Promise<string> {
  const u = await User.findById(userId).select("isTenant tenantId parentTenantId").lean();
  return u ? keyOfUser(u) : String(userId);
}

export type Actor = { userId: string; ownerId: string; key: string; name: string; isMain: boolean };
/** Who is signed in, and their account. Limits are counted on ownerId, the main login. */
export async function getActor(): Promise<Actor | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  await connectDB();
  const u: any = await User.findById(session.user.id).select("name email isTenant tenantId parentTenantId").lean();
  if (!u) return null;
  const key = keyOfUser(u);
  const main: any = u.parentTenantId && !u.isTenant ? await User.findOne({ tenantId: key, isTenant: true }).select("_id").lean() : null;
  return { userId: String(u._id), ownerId: String(main?._id || u._id), key, name: u.name || u.email || "Team member", isMain: !main };
}
