/* eslint-disable @typescript-eslint/no-explicit-any */
// Google sends the user back here after "Sign in with Google".
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import MeetingConnection from "@/models/MeetingConnection";
import { decryptCreds, encryptCreds, googleExchangeCode, verifyState, friendlyError, type GoogleCreds } from "@/lib/meetings";
import { requestOrigin } from "@/lib/request-origin";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (status: string, message?: string) => {
    const to = new URL("/integrations", requestOrigin(req));
    to.searchParams.set("google", status);
    if (message) to.searchParams.set("message", message.slice(0, 200));
    return NextResponse.redirect(to);
  };

  if (url.searchParams.get("error")) return back("error", "Google sign-in was cancelled.");
  const userId = verifyState(url.searchParams.get("state") || "");
  const code = url.searchParams.get("code");
  if (!userId || !code) return back("error", "The sign-in link expired. Please try again.");

  try {
    await connectDB();
    const conn = await MeetingConnection.findOne({ userId, provider: "google" });
    if (!conn) return back("error", "Save your Google credentials first.");
    const creds = decryptCreds<GoogleCreds>(conn.credentialsEnc);
    const redirectUri = creds.redirectUri || `${requestOrigin(req)}/api/meeting-integrations/google/callback`;
    const { refreshToken, email } = await googleExchangeCode(creds, code, redirectUri);
    const token = refreshToken || creds.refreshToken;
    if (!token) return back("error", "Google did not return a refresh token. Remove access in your Google account and try again.");
    conn.credentialsEnc = encryptCreds({ ...creds, refreshToken: token });
    conn.authorized = true;
    conn.accountLabel = email || conn.accountLabel;
    conn.lastError = "";
    await conn.save();
    return back("connected");
  } catch (e: any) {
    return back("error", friendlyError(e));
  }
}
