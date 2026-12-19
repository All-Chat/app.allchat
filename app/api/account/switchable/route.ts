/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { switchableAccounts } from "@/lib/account-switch";

export const dynamic = "force-dynamic";

// GET: accounts the logged-in tenant can switch to (empty for sub-users)
export async function GET() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const originId = String(session.user.originalId || session.user.id);
  const { accounts } = await switchableAccounts(originId);
  return NextResponse.json({
    success: true,
    canSwitch: accounts.length > 1,
    currentId: String(session.user.id),
    originalId: originId,
    accounts,
  });
}
