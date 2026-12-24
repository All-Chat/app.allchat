/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * White Label tab → "Set up in one click": puts AllChat's addresses into the client's Meta app.
 *
 * Meta lets us set webhooks, app domains and the "app removed" address. Login redirect addresses can't be set from
 * outside, at Meta or at Google, so the tab copies those and opens the right page. Nothing that is already in the
 * app is replaced unless the admin agrees.
 */
import { allchatMetaApp, clientVerifyToken, type MetaApp } from "@/lib/meta-app";

const GRAPH = "https://graph.facebook.com/v24.0";

export type ConnectItem = { name: string; ok: boolean; message: string };
export type ConnectResult = { items: ConnectItem[]; /** Settings that point somewhere else now; ask before replacing */ replaces: string[] };

const NAMES: Record<string, string> = { whatsapp_business_account: "WhatsApp messages", page: "Facebook messages and leads", instagram: "Instagram messages" };

async function call(app: Pick<MetaApp, "appId" | "appSecret">, path: string, body?: Record<string, string>) {
  let r: Response;
  try {
    r = await fetch(`${GRAPH}/${app.appId}${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${app.appId}|${app.appSecret}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: body ? new URLSearchParams(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new Error("Meta did not answer. Try again.");
  }
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || d?.error) throw new Error(d?.error?.error_user_msg || d?.error?.message || `Meta error ${r.status}`);
  return d;
}

/** Checks the App ID and App Secret with Meta. Returns the app's name. */
export const checkMetaApp = async (appId: string, appSecret: string): Promise<string> => String((await call({ appId, appSecret }, "?fields=name")).name || "");

const host = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};

/** App domains are a list: the domain is added, the others stay. */
async function addDomains(app: MetaApp, domains: string[]): Promise<ConnectItem> {
  const have: string[] = (await call(app, "?fields=app_domains")).app_domains || [];
  const missing = domains.filter((d) => d && !have.includes(d));
  if (!missing.length) return { name: "App domains", ok: true, message: "Already there" };
  await call(app, "", { app_domains: JSON.stringify([...have, ...missing]) });
  const now: string[] = (await call(app, "?fields=app_domains")).app_domains || [];
  const ok = missing.every((d) => now.includes(d));
  return { name: "App domains", ok, message: ok ? `Added ${missing.join(", ")}` : "Meta did not save it. Add it by hand in App settings → Basic." };
}

export async function connectMetaApp(app: MetaApp, domain: string, replace = false): Promise<ConnectResult> {
  const ours = allchatMetaApp();
  const items: ConnectItem[] = [];
  const replaces: string[] = [];
  const step = async (name: string, job: () => Promise<ConnectItem | null>) => {
    try {
      const r = await job();
      if (r) items.push(r);
    } catch (e: any) {
      items.push({ name, ok: false, message: e?.message || "Failed" });
    }
  };

  // AllChat's own app: only the client's domain is added, everything else is live already
  if (!app.ownerId) {
    await step("App domains", () => addDomains(app, [domain]));
    return { items, replaces };
  }

  // The client's app gets the same webhooks as AllChat's app has now
  const [model, theirs, deauth, theirDeauth]: any[] = await Promise.all([
    call(ours, "/subscriptions"),
    call(app, "/subscriptions"),
    call(ours, "?fields=deauth_callback_url"),
    call(app, "?fields=deauth_callback_url"),
  ]);
  const hooks: any[] = (model.data || []).filter((h: any) => h.active && NAMES[h.object]);
  if (!hooks.length) throw new Error("AllChat's own Meta app has no webhooks to copy.");
  const live = new URL(hooks[0].callback_url).host;

  for (const h of hooks) {
    const now = (theirs.data || []).find((x: any) => x.object === h.object);
    if (now?.callback_url && now.callback_url !== h.callback_url && !replace) {
      replaces.push(`${NAMES[h.object]} (now goes to ${host(now.callback_url)})`);
      continue;
    }
    await step(NAMES[h.object], async () => {
      const fields = [...new Set([...(h.fields || []), ...(now?.callback_url === h.callback_url ? now.fields || [] : [])].map((f: any) => String(f.name || f)))];
      const send = (list: string[]) => call(app, "/subscriptions", { object: h.object, callback_url: h.callback_url, fields: list.join(","), verify_token: clientVerifyToken(app.ownerId!) });
      await send(fields);
      return { name: NAMES[h.object], ok: true, message: "Connected" };
    });
  }

  const bye = deauth.deauth_callback_url;
  if (bye) {
    const now = theirDeauth.deauth_callback_url;
    if (now && now !== bye && !replace) replaces.push(`"App removed" address (now ${host(now)})`);
    else if (now === bye) items.push({ name: "App removed address", ok: true, message: "Already there" });
    else await step("App removed address", async () => (await call(app, "", { deauth_callback_url: bye }), { name: "App removed address", ok: true, message: "Added" }));
  }
  await step("App domains", () => addDomains(app, [...new Set([live, domain].filter(Boolean))]));
  return { items, replaces };
}

/** Does Google accept this address for this app? Null when Google gave no clear answer. */
export async function googleHasRedirect(clientId: string, redirectUri: string): Promise<boolean | null> {
  if (!clientId) return null;
  try {
    const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "openid" });
    const r = await fetch(`https://accounts.google.com/o/oauth2/v2/auth?${q}`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15000) });
    const to = new URL(r.headers.get("location") || "https://x.invalid");
    if (to.hostname !== "accounts.google.com") return null;
    if (!to.pathname.includes("/oauth/error")) return true;
    return Buffer.from(to.searchParams.get("authError") || "", "base64").toString("latin1").includes("redirect_uri_mismatch") ? false : null;
  } catch {
    return null;
  }
}
