/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Settings → Security: delete your own account.
 * GET                 the name to type and the balance that is left
 * POST { confirm }    the account name, typed exactly. The AllChat admin can bring the account back (lib/user-deletion.ts)
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { DeletionError, removeAccount } from "@/lib/user-deletion";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const bad = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** The account of the logged-in person, or why it can't be deleted here */
async function mine(): Promise<{ user: any } | NextResponse> {
  const session: any = await getServerSession(authOptions);
  const me = session?.user;
  if (!me?.id) return bad("Please log in again.", 401);
  if (me.originalId && String(me.originalId) !== String(me.id)) return bad("You are viewing another user's dashboard. Go back to your own account first.", 403);
  await connectDB();
  const user: any = await User.findById(me.id).select("name balance isTenant tenantId").lean();
  if (!user) return bad("Account not found.", 404);
  if (isPlatformAdmin(user.name)) return bad("The AllChat account can't be deleted.", 403);
  return { user };
}

export async function GET() {
  const r = await mine();
  if (r instanceof NextResponse) return r;
  return NextResponse.json({ success: true, name: r.user.name, balance: Number(r.user.balance) || 0 });
}

export async function POST(req: Request) {
  const r = await mine();
  if (r instanceof NextResponse) return r;
  const { user } = r, id = String(user._id);
  const b: any = await req.json().catch(() => ({}));
  if (typeof b?.confirm !== "string" || b.confirm !== user.name) return bad("Type your account name exactly as it is shown.");
  // Their accounts would be left without an owner
  const team = user.isTenant && user.tenantId ? await User.countDocuments({ parentTenantId: user.tenantId }) : 0;
  if (team) return bad(`Your team still has ${team} user${team === 1 ? "" : "s"}. Delete them first.`, 409);
  const customers = await User.countDocuments({ resellerId: id });
  if (customers) return bad(`You still have ${customers} customer${customers === 1 ? "" : "s"}. Delete them first.`, 409);
  try {
    await removeAccount(id, { mode: "user", by: "the user", message: `Account ${user.name} deleted by the user` });
  } catch (e: any) {
    if (e instanceof DeletionError) return bad(e.status === 502 ? "Your auto-pay could not be stopped, so the account is not deleted. Please try again in a minute." : e.message, e.status);
    console.error("[Delete own account]", e);
    return bad("Something went wrong. Please try again.", 500);
  }
  return NextResponse.json({ success: true });
}
