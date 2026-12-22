/* eslint-disable @typescript-eslint/no-explicit-any */
// "Sync now" for Google Contacts: import / update contacts from the user's Google account.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { syncGoogleContacts } from "@/lib/google-workspace";
import { friendlyError } from "@/lib/meetings";

export const maxDuration = 120;

export async function POST() {
  const s = await getServerSession(authOptions);
  const userId = s?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const result = await syncGoogleContacts(String(userId));
    return NextResponse.json({ success: true, result });
  } catch (e: any) {
    console.error("[Google Contacts] Sync failed:", e);
    return NextResponse.json({ success: false, error: friendlyError(e) }, { status: e?.status === 412 ? 412 : 400 });
  }
}
