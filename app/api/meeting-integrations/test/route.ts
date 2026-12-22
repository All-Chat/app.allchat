/* eslint-disable @typescript-eslint/no-explicit-any */
// Check a saved Zoom / Google / Outlook connection still works.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import MeetingConnection from "@/models/MeetingConnection";
import { MEETING_PROVIDERS, type MeetingProvider, decryptCreds, friendlyError, zoomTest, googleTest, googleToken, outlookTest } from "@/lib/meetings";

export async function POST(req: Request) {
  const s = await getServerSession(authOptions);
  const userId = s?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const provider = body?.provider as MeetingProvider;
  if (!MEETING_PROVIDERS.includes(provider)) return NextResponse.json({ success: false, error: "Unknown provider" }, { status: 400 });

  await connectDB();
  const conn: any = await MeetingConnection.findOne({ userId, provider }).lean();
  if (!conn) return NextResponse.json({ success: false, error: "Not connected yet." }, { status: 400 });

  try {
    const creds = decryptCreds(conn.credentialsEnc);
    let label = conn.accountLabel;
    if (provider === "zoom") label = (await zoomTest(creds)).label;
    else if (provider === "outlook") label = (await outlookTest(creds)).label;
    else if (!(conn.scopes || []).length || (conn.scopes || []).some((s: string) => s.includes("calendar"))) await googleTest(creds, conn.calendarId || "primary");
    else await googleToken(creds);
    await MeetingConnection.updateOne({ _id: conn._id }, { $set: { lastError: "", accountLabel: label } });
    return NextResponse.json({ success: true, message: `Connection works${label ? ` (${label})` : ""}.` });
  } catch (e: any) {
    const error = friendlyError(e);
    await MeetingConnection.updateOne({ _id: conn._id }, { $set: { lastError: error } });
    return NextResponse.json({ success: false, error }, { status: 400 });
  }
}
