/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { panelLocked } from "@/lib/panel-password";

/**
 * The signed-in reseller, or null. Uses the account that really logged in, so a reseller
 * viewing one of its sub-users' dashboards can't use the panel from there.
 */
export async function currentReseller(): Promise<any | null> {
  const session: any = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id || (session.user.originalId && String(session.user.originalId) !== String(id))) return null;
  await connectDB();
  const user: any = await User.findById(id);
  if (!user || !user.isReseller || user.accountStatus === "suspended") return null;
  // Its panel password, if one is set, must be typed first
  if (await panelLocked(String(id))) return null;
  return user;
}
