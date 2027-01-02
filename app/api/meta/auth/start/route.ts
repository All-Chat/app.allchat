import crypto from "crypto";
import { NextResponse } from "next/server";
import { getMetaActor, loginUrl, instagramLoginUrl, loginBase } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Sends the browser to Facebook's login, or with ?with=instagram to the login that needs no Facebook Page. A random state in a cookie protects the callback. */
export async function GET(req: Request) {
  const base = await loginBase(req);
  const actor = await getMetaActor();
  if (!actor) return NextResponse.redirect(`${base}/`);
  if (!actor.isOwner) return NextResponse.redirect(`${base}/social/accounts?error=${encodeURIComponent("Only the account owner can connect accounts.")}`);
  try {
    const instagram = new URL(req.url).searchParams.get("with") === "instagram";
    // Both logins come back to the same address; the start of the state tells them apart
    const state = `${instagram ? "ig." : ""}${crypto.randomBytes(24).toString("hex")}`;
    const res = NextResponse.redirect(await (instagram ? instagramLoginUrl : loginUrl)(state, actor.ownerId, base));
    res.cookies.set("meta_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: base.startsWith("https"), maxAge: 600, path: "/" });
    return res;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Could not start the login";
    return NextResponse.redirect(`${base}/social/accounts?error=${encodeURIComponent(msg)}`);
  }
}
