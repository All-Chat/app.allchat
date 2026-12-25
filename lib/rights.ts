/* eslint-disable @typescript-eslint/no-explicit-any */
/** Rights of team members. User.noRights lists what someone may NOT do; the main account may always do everything. */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { RIGHTS, type Right } from "@/lib/rights-list";
import ChatTransfer from "@/models/ChatTransfer";
import User from "@/models/User";

export const missing = (u: any): string[] => (u && !u.isTenant && u.parentTenantId && Array.isArray(u.noRights) ? u.noRights : []);

/** For the start of a route: an answer when this person may not do it, else null. */
export async function rightGuard(right: Right): Promise<Response | null> {
  const id = (await getServerSession(authOptions))?.user?.id;
  if (!id) return null; // the route itself says "Unauthorized"
  await connectDB();
  const u = await User.findById(id).select("isTenant parentTenantId noRights").lean();
  if (!missing(u).includes(right)) return null;
  const message = `You are not allowed to do this (${RIGHTS.find((r) => r.id === right)!.label.toLowerCase()}). Ask the owner of your account.`;
  return Response.json({ success: false, message, error: message, noRight: right }, { status: 403 });
}

/** The chats someone may open: null = all of them. */
export async function onlyChats(u: any, key: string): Promise<Set<string> | null> {
  if (!missing(u).includes("allChats")) return null;
  const mine: any[] = await ChatTransfer.find({ tenantId: key, transferredTo: u._id }).select("phone").lean();
  return new Set(mine.map((t) => String(t.phone).replace(/\D/g, "")));
}
