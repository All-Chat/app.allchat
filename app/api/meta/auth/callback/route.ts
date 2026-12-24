import { NextRequest, NextResponse } from "next/server";
import { getMetaActor, exchangeCode, saveLoginAndSync, loginBase } from "@/lib/meta-social";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const base = await loginBase(req);
  const back = (q: string) => {
    const res = NextResponse.redirect(`${base}/social/accounts?${q}`);
    res.cookies.delete("meta_oauth_state");
    return res;
  };
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return back(`error=${encodeURIComponent(p.get("error_description") || "Facebook login was cancelled.")}`);

  const actor = await getMetaActor();
  if (!actor) return NextResponse.redirect(`${base}/`);

  const state = p.get("state");
  if (!state || state !== req.cookies.get("meta_oauth_state")?.value) return back(`error=${encodeURIComponent("The login link expired. Please try again.")}`);
  const code = p.get("code");
  if (!code) return back(`error=${encodeURIComponent("Facebook did not return a login code.")}`);

  try {
    const { token, expiresAt } = await exchangeCode(code, actor.ownerId, base);
    const r = await saveLoginAndSync(actor.ownerId, actor.actorId, token, expiresAt);
    logActivity({ userId: actor.actorId, type: "integration", status: "success", message: `Connected Facebook: ${r.pages} Page(s), ${r.adAccounts} ad account(s)` });
    return back(`connected=1&pages=${r.pages}&ads=${r.adAccounts}`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Could not connect Facebook";
    logActivity({ userId: actor.actorId, type: "integration", status: "failed", message: `Facebook connect failed: ${msg}` });
    return back(`error=${encodeURIComponent(msg)}`);
  }
}
