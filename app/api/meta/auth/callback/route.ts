import { NextRequest, NextResponse } from "next/server";
import { getMetaActor, connectInstagram, exchangeCode, saveLoginAndSync, loginBase } from "@/lib/meta-social";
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
  if (p.get("error")) return back(`error=${encodeURIComponent(p.get("error_description") || "The login was cancelled.")}`);

  const actor = await getMetaActor();
  if (!actor) return NextResponse.redirect(`${base}/`);

  const state = p.get("state");
  if (!state || state !== req.cookies.get("meta_oauth_state")?.value) return back(`error=${encodeURIComponent("The login link expired. Please try again.")}`);
  const code = p.get("code");
  if (!code) return back(`error=${encodeURIComponent("Meta did not return a login code.")}`);

  const instagram = state.startsWith("ig.");
  try {
    if (instagram) {
      // The start route checks this too, but the callback can be opened by itself
      if (!actor.isOwner) return back(`error=${encodeURIComponent("Only the account owner can connect accounts.")}`);
      const { added, already } = await connectInstagram(actor.ownerId, code, base);
      if (added.length) logActivity({ userId: actor.actorId, type: "integration", status: "success", message: `Connected Instagram: ${added.map((n) => `@${n}`).join(", ")}` });
      return back(`instagram=${encodeURIComponent(added.join(","))}&already=${encodeURIComponent(already.join(","))}`);
    }
    const { token, expiresAt } = await exchangeCode(code, actor.ownerId, base);
    const r = await saveLoginAndSync(actor.ownerId, actor.actorId, token, expiresAt);
    logActivity({ userId: actor.actorId, type: "integration", status: "success", message: `Connected Facebook: ${r.pages} Page(s), ${r.adAccounts} ad account(s)` });
    return back(`connected=1&pages=${r.pages}&ads=${r.adAccounts}`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : `Could not connect ${instagram ? "Instagram" : "Facebook"}`;
    logActivity({ userId: actor.actorId, type: "integration", status: "failed", message: `${instagram ? "Instagram" : "Facebook"} connect failed: ${msg}` });
    return back(`error=${encodeURIComponent(msg)}`);
  }
}
