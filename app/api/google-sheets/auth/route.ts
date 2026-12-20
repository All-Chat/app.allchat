/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { googleAppForHost, oauthClientFor } from "@/lib/google-oauth";
import { hostFromHeaders } from "@/lib/whitelabel";

// GET: Generate Auth URL
// On a white label domain with its own Google app, use theirs (their name on Google's screen,
// back to their domain); otherwise use AllChat's.
export async function GET(req: Request) {
  const app = await googleAppForHost(hostFromHeaders(req.headers));
  const oauth2Client = oauthClientFor(app);

  // Only "drive.file": access to the sheets this app creates (report sheets) and nothing else.
  // It's a non-sensitive scope, so Google doesn't show the "hasn't verified this app" warning.
  // Every Google feature here works on app-created sheets; contact imports from a sheet link
  // don't use the user's Google login. Don't add "spreadsheets" back: it's sensitive and needs
  // Google's app verification.
  const scopes = ["https://www.googleapis.com/auth/drive.file"];

  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: scopes,
    prompt: "consent"
  });

  return NextResponse.json({ url });
}

// ✅ NEW: DELETE: Disconnect Google Account
export async function DELETE() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    // Remove Google tokens and Sheet ID from the user document
    await User.findByIdAndUpdate(session.user.id, {
      $unset: {
        googleSheetId: "",
        googleTokens: ""
      }
    });

    return NextResponse.json({ success: true, message: "Google account disconnected successfully." });
  } catch (error: any) {
    console.error("Error disconnecting Google:", error);
    return NextResponse.json({ success: false, message: error.message || "Internal server error" }, { status: 500 });
  }
}
