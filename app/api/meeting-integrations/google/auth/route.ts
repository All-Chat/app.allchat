// Start "Sign in with Google" with the user's own Google OAuth client (saved first).
// ?feature=calendar|contacts|drive asks for that permission, keeping the ones already granted.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import MeetingConnection from "@/models/MeetingConnection";
import { decryptCreds, encryptCreds, googleAuthUrl, signState, GOOGLE_FEATURE_SCOPES, type GoogleCreds, type GoogleFeature } from "@/lib/meetings";
import { requestOrigin } from "@/lib/request-origin";
import { blockedApps } from "@/lib/integration-access";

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

  const feature = (new URL(req.url).searchParams.get("feature") || "calendar") as GoogleFeature;
  if (!(feature in GOOGLE_FEATURE_SCOPES)) return NextResponse.json({ success: false, error: "Unknown feature" }, { status: 400 });
  {
    const blocked = await blockedApps(String(userId));
    const needs = feature === "contacts" ? ["google-contacts"] : feature === "drive" ? ["google-drive"] : ["google-calendar", "google-meet"];
    if (feature !== "reviews" && needs.every((a) => blocked.has(a))) return NextResponse.json({ success: false, error: "This app isn't available on your plan. Contact your admin to turn it on." }, { status: 403 });
  }
  const scopes = Array.from(new Set([...((conn.scopes as string[]) || []), GOOGLE_FEATURE_SCOPES[feature]]));

  return NextResponse.json({ success: true, url: googleAuthUrl(creds, redirectUri, signState(String(userId), feature), scopes) });
}
