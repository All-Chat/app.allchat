import crypto from "crypto";
import { NextResponse } from "next/server";
import { getMetaActor, loginUrl, loginBase } from "@/lib/meta-social";

export const runtime = "nodejs";

/** Sends the browser to Facebook's login. A random state in a cookie protects the callback. */
export async function GET(req: Request) {
  const base = await loginBase(req);
  const actor = await getMetaActor();
  if (!actor) return NextResponse.redirect(`${base}/`);
  if (!actor.isOwner) return NextResponse.redirect(`${base}/social/accounts?error=${encodeURIComponent("Only the account owner can connect Facebook.")}`);
  try {
    const state = crypto.randomBytes(24).toString("hex");
    const res = NextResponse.redirect(await loginUrl(state, actor.ownerId, base));
    res.cookies.set("meta_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: base.startsWith("https"), maxAge: 600, path: "/" });
    return res;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Could not start Facebook login";
    return NextResponse.redirect(`${base}/social/accounts?error=${encodeURIComponent(msg)}`);
  }
}
