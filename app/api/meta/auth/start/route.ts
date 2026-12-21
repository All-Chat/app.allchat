import crypto from "crypto";
import { NextResponse } from "next/server";
import { getMetaActor, loginUrl, appBaseUrl } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Sends the browser to Facebook's login. A random state in a cookie protects the callback. */
export async function GET() {
  const actor = await getMetaActor();
  if (!actor) return NextResponse.redirect(`${appBaseUrl()}/`);
  if (!actor.isOwner) return NextResponse.redirect(`${appBaseUrl()}/social/accounts?error=${encodeURIComponent("Only the account owner can connect Facebook.")}`);
  try {
    const state = crypto.randomBytes(24).toString("hex");
    const res = NextResponse.redirect(loginUrl(state));
    res.cookies.set("meta_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: appBaseUrl().startsWith("https"), maxAge: 600, path: "/" });
    return res;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Could not start Facebook login";
    return NextResponse.redirect(`${appBaseUrl()}/social/accounts?error=${encodeURIComponent(msg)}`);
  }
}
