import { getServerSession } from "next-auth";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { BUSINESS_SCOPE, loginsOf } from "@/lib/google-business";
import { BUSINESS_CALLBACK, googleAppForHost } from "@/lib/google-oauth";
import { googleExchangeCode, verifyState } from "@/lib/meetings";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { encryptSecret } from "@/lib/totp";
import { hostFromHeaders } from "@/lib/whitelabel";
import GoogleBusiness from "@/models/GoogleBusiness";

/** Google sends the user back here after "Connect with Google". */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, app = await googleAppForHost(hostFromHeaders(req.headers), BUSINESS_CALLBACK);
  const back = (message = "") => {
    const to = new URL("/google-business", app.redirectUri);
    to.searchParams.set("google", message ? "error" : "connected");
    if (message) to.searchParams.set("message", message);
    return NextResponse.redirect(to);
  };
  if (q.get("error")) return back("You stopped at Google. Please try again.");
  const state = verifyState(q.get("state") || ""), code = q.get("code"), userId = (await getServerSession(authOptions))?.user?.id;
  // The person who comes back must be the one who started: otherwise somebody could get another person's business into their own account
  if (!code || !userId || state?.feature !== "business" || state.userId !== String(userId)) return back("That took too long. Please try again.");
  try {
    const { refreshToken, email, scopes } = await googleExchangeCode(app, code, app.redirectUri);
    if (!scopes.includes(BUSINESS_SCOPE)) return back("Please tick the box for your business on Google's page, and try again.");
    if (!refreshToken) return back("Google did not send everything. Please try again.");
    const have = await loginsOf(userId), known = have.find((l) => email && l.email === email), login = { email, refreshEnc: encryptSecret(refreshToken), appOwnerId: app.ownerId };
    if (known) await GoogleBusiness.updateOne({ userId, "logins.id": known.id }, { $set: { "logins.$": { id: known.id, ...login } } });
    else {
      const { limit } = await checkLimit(userId, "googleAccounts");
      if (have.length && limit !== -1 && have.length >= Math.max(1, limit)) return back("You can't connect more Google accounts. Please ask your admin for more.");
      await GoogleBusiness.updateOne({ userId }, { $push: { logins: { id: randomUUID(), ...login } } }, { upsert: true });
      await incrementUsage(userId, "googleAccounts");
    }
    return back();
  } catch (e) {
    console.error("[google business] sign-in:", (e as Error)?.message);
    return back("Google could not connect your account. Please try again.");
  }
}
