// Start "Sign in with Google" with the user's own Google OAuth client (saved first).
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import MeetingConnection from "@/models/MeetingConnection";
import { decryptCreds, encryptCreds, googleAuthUrl, signState, type GoogleCreds } from "@/lib/meetings";
import { requestOrigin } from "@/lib/request-origin";

export async function GET(req: Request) {
  const s = await getServerSession(authOptions);
  const userId = s?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

  await connectDB();
  const conn = await MeetingConnection.findOne({ userId, provider: "google" });
  if (!conn) return NextResponse.json({ success: false, error: "Save your Google Client ID and Client Secret first." }, { status: 400 });

  const redirectUri = `${requestOrigin(req)}/api/meeting-integrations/google/callback`;
  const creds = decryptCreds<GoogleCreds>(conn.credentialsEnc);
  // The callback must send the same redirect URI back to Google.
  conn.credentialsEnc = encryptCreds({ ...creds, redirectUri });
  await conn.save();

  return NextResponse.json({ success: true, url: googleAuthUrl(creds, redirectUri, signState(String(userId))) });
}
