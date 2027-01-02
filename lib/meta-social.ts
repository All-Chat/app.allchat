/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Facebook Pages, Instagram, Meta Ads and Lead Ads for AllChat.
 *
 * - One Facebook login per AllChat account (the tenant owner; sub-users share it).
 * - Instagram accounts can also be connected on their own, without a Facebook Page (Meta's "Unified Login").
 * - Tokens are stored encrypted and never sent to the browser.
 * - Every Graph call carries appsecret_proof.
 */
import crypto from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { encryptSecret, decryptSecret } from "@/lib/totp";
import { allchatAppId, allchatMetaApp, appThatSigned, metaAppForUser, secretOfApp, type MetaApp } from "@/lib/meta-app";
import User from "@/models/User";
import { effectiveSidebar } from "@/lib/sidebar-access";
import { checkLimit, incrementUsage, type LimitResource } from "@/lib/limits";
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount, { IMetaSocialAccount } from "@/models/MetaSocialAccount";

export const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || process.env.META_GRAPH_VERSION || "v24.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** Permissions asked for at login. Each one needs Advanced Access (App Review) for other businesses. */
export const META_SCOPES: {
  scope: string;
  label: string;
  area: "Facebook" | "Instagram" | "Ads" | "Leads" | "Business";
  /** Not approved for AllChat's Meta app yet: one such name in the login address makes the whole login fail. */
  extra?: true;
}[] = [
  { scope: "pages_show_list", label: "See the list of your Pages", area: "Facebook" },
  { scope: "pages_read_engagement", label: "Read Page posts and followers", area: "Facebook" },
  { scope: "pages_manage_posts", label: "Publish Page posts and videos", area: "Facebook" },
  { scope: "pages_manage_engagement", label: "Reply to, hide and delete comments", area: "Facebook" },
  { scope: "pages_read_user_content", label: "Read comments on Page posts", area: "Facebook" },
  { scope: "pages_manage_metadata", label: "Subscribe Pages to webhooks", area: "Facebook" },
  { scope: "pages_messaging", label: "Send and receive Messenger messages", area: "Facebook" },
  { scope: "read_insights", label: "Read Page insights", area: "Facebook" },
  { scope: "instagram_basic", label: "Read Instagram profile and media", area: "Instagram" },
  { scope: "instagram_content_publish", label: "Publish posts, reels and stories", area: "Instagram" },
  { scope: "instagram_manage_comments", label: "Manage Instagram comments", area: "Instagram" },
  { scope: "instagram_manage_insights", label: "Read Instagram insights", area: "Instagram" },
  { scope: "instagram_manage_messages", label: "Send and receive Instagram DMs", area: "Instagram" },
  { scope: "ads_management", label: "Create and edit ad campaigns", area: "Ads" },
  { scope: "ads_read", label: "Read ad performance", area: "Ads" },
  { scope: "leads_retrieval", label: "Download Lead Ads submissions", area: "Leads" },
  { scope: "pages_manage_ads", label: "Use Page lead forms in ads", area: "Leads" },
  { scope: "business_management", label: "Read Business Manager assets", area: "Business" },
  { scope: "instagram_manage_contents", label: "Delete Instagram posts", area: "Instagram", extra: true },
  { scope: "instagram_manage_engagement", label: "Like Instagram posts and comments", area: "Instagram", extra: true },
  { scope: "instagram_shopping_tag_products", label: "Tag products in Instagram posts", area: "Instagram", extra: true },
  { scope: "catalog_management", label: "Read your product catalogue", area: "Business", extra: true },
  { scope: "instagram_manage_upcoming_events", label: "Make Instagram events", area: "Instagram", extra: true },
  { scope: "instagram_creator_marketplace_discovery", label: "Find influencers", area: "Instagram", extra: true },
  { scope: "instagram_branded_content_ads_brand", label: "Ask influencers for partnership ads", area: "Instagram", extra: true },
  { scope: "marketing_messages_messenger", label: "Send Messenger offers", area: "Facebook", extra: true },
  { scope: "pages_utility_messaging", label: "Send Messenger updates", area: "Facebook", extra: true },
  { scope: "instagram_manage_events", label: "Report sales from Instagram chats", area: "Instagram", extra: true },
  { scope: "page_events", label: "Report sales from Messenger chats", area: "Facebook", extra: true },
];

export class MetaError extends Error {
  code?: number;
  subcode?: number;
  status: number;
  constructor(message: string, status = 400, code?: number, subcode?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.subcode = subcode;
  }
  /** The token was revoked, expired or the password changed. */
  get tokenInvalid() {
    return this.code === 190 || this.code === 102;
  }
}

/** Runs a call that needs one of the newer permissions, and says so in plain words when Meta refuses for that reason. */
export async function withPermission<T>(scope: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (e instanceof MetaError && (e.code === 3 || e.code === 10 || (e.code && e.code >= 200 && e.code < 300)))
      throw new MetaError(`Meta didn't allow this. It needs the permission "${scope}": once Meta approves it for AllChat, connect the account again. (Meta says: ${e.message})`, 403, e.code, e.subcode);
    throw e;
  }
}

/** The Meta app this account logs in with: the white label client's own, or ours. */
export async function appCreds(userId: string): Promise<MetaApp> {
  const app = await metaAppForUser(userId);
  if (!app.appId || !app.appSecret) throw new MetaError("META_APP_ID / META_APP_SECRET are missing in .env.local", 500);
  return app;
}

/** Which app made a token. Filled when a token is read from the database or received; not listed = ours. */
const madeBy = new Map<string, string>();
export function markToken(token: string, appId: string) {
  if (appId === allchatAppId()) return;
  if (madeBy.size > 5000) madeBy.clear();
  madeBy.set(token, appId);
}

export function appBaseUrl() {
  // The dashboard's own domain (where people are signed in): the Facebook login must come back to it.
  return (process.env.META_PUBLIC_URL || process.env.NEXTAUTH_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export const oauthRedirectUri = (base = appBaseUrl()) => `${base}/api/meta/auth/callback`;

/** Where the Facebook login comes back to: the white label domain the person is signed in on, or our own. */
export async function loginBase(req: Request): Promise<string> {
  const { findBrandOwnerByHost, hostFromHeaders } = await import("@/lib/whitelabel");
  const owner = await findBrandOwnerByHost(hostFromHeaders(req.headers)).catch(() => null);
  return owner?.whiteLabel?.brandUrl ? `https://${owner.whiteLabel.brandUrl}` : appBaseUrl();
}

/** Signed with the secret of the app that made the token. Null when that app was removed (Meta then decides). */
async function proof(token: string) {
  const appId = madeBy.get(token);
  const secret = appId ? await secretOfApp(appId) : allchatMetaApp().appSecret;
  if (!appId && !secret) throw new MetaError("META_APP_SECRET is missing in .env.local", 500);
  return secret ? crypto.createHmac("sha256", secret).update(token).digest("hex") : null;
}

type GraphOpts = {
  token?: string;
  method?: "GET" | "POST" | "DELETE";
  params?: Record<string, any>;
  body?: Record<string, any>;
  /** Meta answers with ids as plain numbers here: keep them as text, long ones would be rounded */
  longIds?: boolean;
  /** WhatsApp tokens can be from another Meta app, so they are not signed with ours (like every other WhatsApp call) */
  unsigned?: boolean;
};

/** Call the Graph API. Objects/arrays in params/body are sent as JSON strings, as Meta expects. */
export async function graph<T = any>(path: string, opts: GraphOpts = {}): Promise<T> {
  const { token, method = "GET", params = {}, body } = opts;
  const url = new URL(path.startsWith("http") ? path : `${GRAPH}${path.startsWith("/") ? "" : "/"}${path}`);
  const enc = (v: any) => (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, enc(v));
  if (token) {
    url.searchParams.set("access_token", token);
    const signed = opts.unsigned ? null : await proof(token);
    if (signed) url.searchParams.set("appsecret_proof", signed);
  }
  let init: RequestInit = { method, cache: "no-store" };
  if (body) {
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== null && v !== "") form.set(k, enc(v));
    init = { ...init, body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } };
  }
  const res = await fetch(url.toString(), init);
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(opts.longIds ? text.replace(/"(?:[^"\\]|\\.)*"|(?<![\d.])\d{15,}(?![\d.])/g, (m) => (m[0] === '"' ? m : `"${m}"`)) : text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok || data?.error) {
    const e = data?.error || {};
    const msg = e.error_user_msg || e.message || `Meta request failed (${res.status})`;
    throw new MetaError(msg, res.status >= 500 ? 502 : 400, e.code, e.error_subcode);
  }
  return data as T;
}

/** Follow `paging.next` up to `max` rows. */
export async function graphAll<T = any>(path: string, opts: GraphOpts = {}, max = 500): Promise<T[]> {
  const out: T[] = [];
  let page: any = await graph(path, opts);
  while (page) {
    out.push(...(page.data || []));
    if (out.length >= max || !page.paging?.next) break;
    page = await graph(page.paging.next);
  }
  return out.slice(0, max);
}

const TAG = /^app:(\d+)\|/;
/** Encrypts a token. A client's own app is written in front of it: "app:123|token". */
export const seal = (t: string) => encryptSecret(madeBy.has(t) ? `app:${madeBy.get(t)}|${t}` : t);
export function unseal(sealed: string) {
  const text = decryptSecret(sealed);
  const appId = TAG.exec(text)?.[1];
  if (!appId) return text;
  const token = text.replace(TAG, "");
  madeBy.set(token, appId);
  return token;
}
/** The app a saved token belongs to. */
export function appOfSealed(sealed: string) {
  try {
    return TAG.exec(decryptSecret(sealed))?.[1] || allchatAppId();
  } catch {
    return allchatAppId();
  }
}

// ---------------------------------------------------------------------------
// Who is asking
// ---------------------------------------------------------------------------

export type MetaActor = {
  ownerId: string;
  actorId: string;
  actorName: string;
  isOwner: boolean;
  /** Sidebar links / sections turned off for this user by the AllChat admin or their tenant owner. */
  blocked: string[];
};

/** Meta pages and the sidebar section each belongs to (for the server-side access check). */
const META_PAGES: Record<string, string> = {
  "/social/accounts": "Social Media",
  "/social/publish": "Social Media",
  "/social/calendar": "Social Media",
  "/social/inbox": "Social Media",
  "/social/comments": "Social Media",
  "/social/insights": "Social Media",
  "/social/hashtags": "Social Tools",
  "/social/influencers": "Social Tools",
  "/social/events": "Social Tools",
  "/social/messenger": "Social Tools",
  "/social/sales": "Social Tools",
  "/meta-ads": "Meta Ads",
  "/meta-ads/create": "Meta Ads",
  "/meta-ads/performance": "Meta Ads",
  "/meta-ads/results": "Meta Ads",
  "/meta-ads/billing": "Meta Ads",
  "/lead-ads": "Lead Ads",
  "/lead-ads/forms": "Lead Ads",
  "/lead-ads/settings": "Lead Ads",
  "/stores": "E-commerce",
};

export function pageAllowed(actor: Pick<MetaActor, "blocked">, href: string) {
  const cat = META_PAGES[href];
  return !actor.blocked.includes(href) && !(cat && actor.blocked.includes(`category:${cat}`));
}

/** Session user, and the account that owns the Meta connection (sub-users use their tenant owner's). */
export async function getMetaActor(): Promise<MetaActor | null> {
  const [, session] = await Promise.all([connectDB(), getServerSession(authOptions)]);
  const actorId = session?.user?.id;
  if (!actorId) return null;
  const SIDEBAR = "hiddenSidebarLinks removedSidebarLinks tenantHiddenSidebarLinks tenantRemovedSidebarLinks";
  const me: any = await User.findById(actorId).select(`name parentTenantId ${SIDEBAR}`).lean();
  if (!me) return null;
  let ownerId = String(actorId);
  let parent: any = null;
  if (me.parentTenantId) {
    parent =
      (await User.findOne({ tenantId: me.parentTenantId, isTenant: true }).select(`_id ${SIDEBAR}`).lean()) ||
      (await User.findOne({ tenantId: me.parentTenantId }).select(`_id ${SIDEBAR}`).lean());
    if (parent?._id) ownerId = String(parent._id);
  }
  const eff = effectiveSidebar(me, parent);
  return {
    ownerId,
    actorId: String(actorId),
    actorName: me.name || "",
    isOwner: ownerId === String(actorId),
    blocked: [...eff.hiddenSidebarLinks, ...eff.removedSidebarLinks],
  };
}

// ---------------------------------------------------------------------------
// What team members may do (the owner can always do everything)
// ---------------------------------------------------------------------------

export type TeamPerm = "publish" | "engage" | "manageAds" | "manageLeads";
export const TEAM_DEFAULTS: Record<TeamPerm, boolean> = { publish: true, engage: true, manageAds: false, manageLeads: true };
const TEAM_WORDS: Record<TeamPerm, string> = {
  publish: "publish or change posts",
  engage: "reply to messages and comments",
  manageAds: "create or change ad campaigns",
  manageLeads: "manage leads and lead settings",
};

export async function teamRules(ownerId: string): Promise<Record<TeamPerm, boolean>> {
  const conn: any = await MetaConnection.findOne({ userId: ownerId }).select("team").lean();
  return { ...TEAM_DEFAULTS, ...(conn?.team || {}) };
}

export async function canDo(actor: MetaActor, perm: TeamPerm) {
  if (actor.isOwner) return true;
  return (await teamRules(actor.ownerId))[perm] === true;
}

export async function requireCan(actor: MetaActor, perm: TeamPerm) {
  if (!(await canDo(actor, perm))) throw new MetaError(`The account owner hasn't allowed team members to ${TEAM_WORDS[perm]}.`, 403);
}

/** Throws 403 unless at least one of these pages is open to this user. */
export function requirePage(actor: MetaActor, ...pages: string[]) {
  if (!pages.some((p) => pageAllowed(actor, p))) throw new MetaError("You don't have access to this page. Ask your admin or account owner.", 403);
}

export function requireOwner(actor: MetaActor, what = "do this") {
  if (!actor.isOwner) throw new MetaError(`Only the account owner can ${what}.`, 403);
}

// ---------------------------------------------------------------------------
// Plan limits (admin panel → Limits). Counted on the account owner.
// ---------------------------------------------------------------------------

/** Throws 429 when the owner's plan limit for this resource is used up. */
export async function requireLimit(ownerId: string, resource: LimitResource, count = 1) {
  const r = await checkLimit(ownerId, resource);
  if (!r.allowed || (r.limit >= 0 && r.remaining < count)) throw new MetaError(r.message || "Plan limit reached. Contact your admin to increase it.", 429);
}

export const countUsage = (ownerId: string, resource: LimitResource, count = 1) => incrementUsage(ownerId, resource, count);

/**
 * "Connected Pages & Instagram" limit: how many accounts may be switched on at once.
 * Extra accounts are switched off (oldest stay on). Also stores the current number as usage.
 */
export async function applyAccountLimit(ownerId: string) {
  const owner: any = await User.findById(ownerId).select("limits.socialAccounts").lean();
  const lim = owner?.limits?.socialAccounts || { max: -1, period: "unlimited" };
  const capped = lim.period !== "unlimited" && Number(lim.max) >= 0;
  if (capped) {
    const on = await MetaSocialAccount.find({ userId: ownerId, enabled: true }).sort({ createdAt: 1 }).select("_id").lean();
    const extra = on.slice(Number(lim.max)).map((a) => a._id);
    if (extra.length) await MetaSocialAccount.updateMany({ _id: { $in: extra } }, { $set: { enabled: false, lastError: "Switched off: plan limit for connected accounts reached." } });
  }
  const count = await MetaSocialAccount.countDocuments({ userId: ownerId, enabled: true });
  await User.updateOne({ _id: ownerId }, { $set: { "usage.socialAccounts.count": count } }).catch(() => {});
  return { capped, max: capped ? Number(lim.max) : -1, count };
}

type Access = { pages?: string[]; ownerOnly?: boolean };

/** Wrap a route: 401 when signed out, 403 without access, Meta errors become JSON with the right status. */
export function metaRoute<A extends any[]>(fn: (actor: MetaActor, ...args: A) => Promise<Response>, access: Access = {}) {
  return async (...args: A): Promise<Response> => {
    try {
      const actor = await getMetaActor();
      if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });
      if (access.ownerOnly && !actor.isOwner) return Response.json({ error: "Only the account owner can open this." }, { status: 403 });
      if (access.pages?.length && !access.pages.some((p) => pageAllowed(actor, p)))
        return Response.json({ error: "You don't have access to this page. Ask your admin or account owner." }, { status: 403 });
      return await fn(actor, ...args);
    } catch (err: any) {
      if (err instanceof MetaError) {
        if (err.tokenInvalid) {
          // Page tokens never expire, the user token does after ~60 days. Only the dead
          // user token marks the connection expired (that stops Ads + Refresh, not posting).
          const actor = await getMetaActor().catch(() => null);
          const userDead = actor && (await getConnection(actor.ownerId, false)) ? !(await userTokenAlive(actor.ownerId)) : false;
          if (actor && userDead) await MetaConnection.updateOne({ userId: actor.ownerId }, { status: "EXPIRED", lastError: err.message }).catch(() => {});
          return Response.json(
            {
              error: userDead
                ? "Your Facebook login has expired. Click Reconnect in Social Media → Connected Accounts (takes one click, nothing is lost)."
                : "Meta no longer lets AllChat use this Page or Instagram account (password changed, access removed or admin role lost). Reconnect in Social Media → Connected Accounts.",
              reconnect: true,
            },
            { status: 409 }
          );
        }
        return Response.json({ error: err.message, code: err.code }, { status: err.status });
      }
      console.error("[Meta]", err?.message || err);
      return Response.json({ error: err?.message || "Something went wrong" }, { status: 500 });
    }
  };
}

export async function getConnection(ownerId: string, required = true) {
  const conn = await MetaConnection.findOne({ userId: ownerId, status: { $ne: "DISCONNECTED" } });
  if (!conn && required) throw new MetaError("Connect your Facebook account first (Social Media → Accounts).", 412);
  return conn;
}

/** Does the stored ~60-day user token still work? */
export async function userTokenAlive(ownerId: string) {
  const conn = await MetaConnection.findOne({ userId: ownerId }).select("accessToken").lean();
  if (!conn) return false;
  try {
    await graph("/me", { token: unseal(conn.accessToken), params: { fields: "id" } });
    return true;
  } catch (e) {
    return !(e instanceof MetaError && e.tokenInvalid);
  }
}

export async function userToken(ownerId: string) {
  const conn = await getConnection(ownerId);
  return unseal(conn!.accessToken);
}

export async function getAccount(ownerId: string, accountId: string) {
  const acc = await MetaSocialAccount.findOne({ userId: ownerId, accountId, enabled: true });
  if (!acc) throw new MetaError("That Page or Instagram account is not connected.", 404);
  return acc;
}

export const accountToken = (acc: Pick<IMetaSocialAccount, "accessToken">) => unseal(acc.accessToken);

// ---------------------------------------------------------------------------
// Login + sync
// ---------------------------------------------------------------------------

export async function loginUrl(state: string, userId: string, base = appBaseUrl()) {
  const { appId, socialConfigId } = await appCreds(userId);
  const u = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  u.searchParams.set("client_id", appId);
  u.searchParams.set("redirect_uri", oauthRedirectUri(base));
  u.searchParams.set("state", state);
  u.searchParams.set("response_type", "code");
  if (socialConfigId) u.searchParams.set("config_id", socialConfigId);
  else u.searchParams.set("scope", META_SCOPES.filter((s) => !s.extra || process.env.META_EXTRA_SCOPES === "1").map((s) => s.scope).join(","));
  u.searchParams.set("auth_type", "rerequest");
  return u.toString();
}

export async function exchangeCode(code: string, userId: string, base = appBaseUrl()) {
  const { appId, appSecret } = await appCreds(userId);
  const short = await graph<{ access_token: string }>("/oauth/access_token", {
    params: { client_id: appId, client_secret: appSecret, redirect_uri: oauthRedirectUri(base), code },
  });
  const long = await graph<{ access_token: string; expires_in?: number }>("/oauth/access_token", {
    params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: short.access_token },
  });
  markToken(long.access_token, appId);
  return { token: long.access_token, expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null };
}

// ---------------------------------------------------------------------------
// Instagram without a Facebook Page ("Instagram API with Unified Login")
// Same app, permissions and Graph host as above; the token belongs to the customer's business portfolio.
// ---------------------------------------------------------------------------

export async function instagramLoginUrl(state: string, userId: string, base = appBaseUrl()) {
  const { appId, igConfigId } = await appCreds(userId);
  if (!igConfigId) throw new MetaError("Instagram login is not set up yet. AllChat admin: put the configuration ID from Meta in META_INSTAGRAM_CONFIG_ID and restart AllChat.", 412);
  const u = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  u.searchParams.set("client_id", appId);
  u.searchParams.set("config_id", igConfigId);
  u.searchParams.set("redirect_uri", oauthRedirectUri(base));
  u.searchParams.set("state", state);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("prompt", "login"); // always offer "Log in with Instagram", also to people signed in to Facebook
  return u.toString();
}

const IG_FIELDS = "id,username,name,profile_picture_url,followers_count,media_count";
const igProfile = (ig: any) => ({
  name: ig.name || ig.username || "",
  username: ig.username || "",
  picture: ig.profile_picture_url || "",
  followers: ig.followers_count || 0,
  mediaCount: ig.media_count || 0,
  status: "ACTIVE" as const,
  lastError: null,
});

async function subscribeInstagram(igId: string, token: string) {
  try {
    await graph(`/${igId}/subscribed_apps`, { token, method: "POST", body: { subscribed_fields: "messages,comments" } });
    return true;
  } catch (e: any) {
    console.warn(`[Meta] webhook subscribe failed for Instagram ${igId}:`, e?.message);
    return false;
  }
}

/** Finish an Instagram login: save every Instagram account the person shared. */
export async function connectInstagram(ownerId: string, code: string, base = appBaseUrl()) {
  const { appId, appSecret } = await appCreds(ownerId);
  const { access_token: token } = await graph<{ access_token: string }>("/oauth/access_token", {
    params: { client_id: appId, client_secret: appSecret, redirect_uri: oauthRedirectUri(base), code },
  });
  markToken(token, appId);
  const me = await graph("/me", { token, params: { fields: "id" } });
  const shared = await graphAll("/me/assigned_instagram_accounts", { token, params: { fields: "id,username", limit: 100 } }, 300);
  if (!shared.length) throw new MetaError("No Instagram account was shared. It must be a Business or Creator account (Instagram app → Settings → Account type), not a personal one.");

  const added: string[] = [];
  const already: string[] = [];
  for (const s of shared) {
    const key = { userId: ownerId, platform: "instagram" as const, accountId: String(s.id) };
    // Connected through its Facebook Page: leave it, ads need that Page
    if (await MetaSocialAccount.exists({ ...key, igLoginId: null })) {
      already.push(s.username);
      continue;
    }
    const ig = await graph(`/${s.id}`, { token, params: { fields: IG_FIELDS } }).catch(() => s);
    const webhookSubscribed = await subscribeInstagram(key.accountId, token);
    await MetaSocialAccount.updateOne(
      key,
      { $set: { ...igProfile(ig), pageId: key.accountId, igLoginId: String(me.id), accessToken: seal(token), webhookSubscribed }, $setOnInsert: { enabled: true } },
      { upsert: true }
    );
    added.push(ig.username || s.username);
  }
  await applyAccountLimit(ownerId);
  return { added, already };
}

/** Reload the Instagram accounts that were connected without Facebook. One that stopped working is marked, the others go on. */
export async function refreshInstagramLogins(ownerId: string) {
  const list = await MetaSocialAccount.find({ userId: ownerId, igLoginId: { $ne: null } });
  await Promise.all(
    list.map(async (acc) => {
      try {
        const token = accountToken(acc);
        const ig = await graph(`/${acc.accountId}`, { token, params: { fields: IG_FIELDS } });
        acc.set({ ...igProfile(ig), webhookSubscribed: await subscribeInstagram(acc.accountId, token) });
      } catch (e: any) {
        acc.set({ status: "ERROR", lastError: e?.message || "Instagram did not answer." });
      }
      await acc.save();
    })
  );
  return list.length;
}

const PAGE_FIELDS =
  "id,name,access_token,category,tasks,picture{url},followers_count,fan_count," +
  "instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}";

/** Save the login, then (re)load Pages, Instagram accounts and ad accounts. */
export async function saveLoginAndSync(ownerId: string, actorId: string, token: string, expiresAt: Date | null) {
  const me = await graph("/me", { token, params: { fields: "id,name,picture{url}" } });
  const perms = await graph("/me/permissions", { token });
  const granted = (perms.data || []).filter((p: any) => p.status === "granted").map((p: any) => p.permission);
  const declined = (perms.data || []).filter((p: any) => p.status !== "granted").map((p: any) => p.permission);

  await MetaConnection.findOneAndUpdate(
    { userId: ownerId },
    {
      $set: {
        fbUserId: me.id,
        fbUserName: me.name,
        fbUserPicture: me.picture?.data?.url || "",
        accessToken: seal(token),
        tokenExpiresAt: expiresAt,
        scopes: granted,
        declinedScopes: declined,
        status: "CONNECTED",
        lastError: null,
        removedAccounts: [],
        connectedBy: actorId,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return syncAssets(ownerId);
}

export async function syncAssets(ownerId: string) {
  const conn = await getConnection(ownerId);
  const token = unseal(conn!.accessToken);
  // Pick up permissions changed on Facebook since the last login
  try {
    const perms = await graph("/me/permissions", { token });
    const scopes = (perms.data || []).filter((p: any) => p.status === "granted").map((p: any) => p.permission);
    const declined = (perms.data || []).filter((p: any) => p.status !== "granted").map((p: any) => p.permission);
    await MetaConnection.updateOne({ userId: ownerId }, { $set: { scopes, declinedScopes: declined } });
    conn!.scopes = scopes;
  } catch (e: any) {
    if (e instanceof MetaError && e.tokenInvalid) throw e;
  }
  const pages = await graphAll("/me/accounts", { token, params: { fields: PAGE_FIELDS, limit: 100 } }, 300);

  const removed = new Set(conn!.removedAccounts || []);
  const seen: string[] = [];
  const madeByApp = madeBy.get(token) || allchatAppId();
  for (const p of pages) {
    const ig = p.instagram_business_account;
    if (removed.has(p.id) && (!ig?.id || removed.has(ig.id))) continue;
    markToken(p.access_token, madeByApp); // Page tokens belong to the same app as the login
    const pageToken = seal(p.access_token);
    seen.push(`facebook:${p.id}`);
    let webhookSubscribed = false;
    try {
      await graph(`/${p.id}/subscribed_apps`, {
        token: p.access_token,
        method: "POST",
        body: { subscribed_fields: "messages,messaging_postbacks,message_echoes,message_reads,feed,leadgen" },
      });
      webhookSubscribed = true;
    } catch (e: any) {
      console.warn(`[Meta] webhook subscribe failed for page ${p.id}:`, e?.message);
    }
    if (!removed.has(p.id)) await MetaSocialAccount.updateOne(
      { userId: ownerId, platform: "facebook", accountId: p.id },
      {
        $set: {
          pageId: p.id,
          name: p.name,
          picture: p.picture?.data?.url || "",
          category: p.category || "",
          followers: p.followers_count ?? p.fan_count ?? 0,
          accessToken: pageToken,
          tasks: p.tasks || [],
          webhookSubscribed,
          status: "ACTIVE",
          lastError: null,
        },
        $setOnInsert: { enabled: true },
      },
      { upsert: true }
    );
    if (ig?.id && !removed.has(ig.id)) {
      seen.push(`instagram:${ig.id}`);
      await MetaSocialAccount.updateOne(
        { userId: ownerId, platform: "instagram", accountId: ig.id },
        {
          $set: {
            pageId: p.id,
            igLoginId: null,
            name: ig.name || ig.username,
            username: ig.username || "",
            picture: ig.profile_picture_url || "",
            followers: ig.followers_count || 0,
            mediaCount: ig.media_count || 0,
            accessToken: pageToken,
            tasks: p.tasks || [],
            webhookSubscribed,
            status: "ACTIVE",
            lastError: null,
          },
          $setOnInsert: { enabled: true },
        },
        { upsert: true }
      );
    }
  }

  // Pages the person no longer manages are removed.
  const existing = await MetaSocialAccount.find({ userId: ownerId, igLoginId: null }).select("platform accountId").lean();
  const gone = existing.filter((a) => !seen.includes(`${a.platform}:${a.accountId}`)).map((a) => a._id);
  if (gone.length) await MetaSocialAccount.deleteMany({ _id: { $in: gone } });

  let adAccounts: any[] = [];
  if (conn!.scopes.includes("ads_read") || conn!.scopes.includes("ads_management")) {
    try {
      const rows = await graphAll("/me/adaccounts", {
        token,
        params: { fields: "id,account_id,name,currency,account_status,timezone_name,amount_spent", limit: 100 },
      });
      adAccounts = rows.map((a: any) => ({
        id: a.id,
        accountId: a.account_id,
        name: a.name,
        currency: a.currency,
        status: a.account_status,
        timezone: a.timezone_name,
        amountSpent: a.amount_spent,
      }));
    } catch (e: any) {
      console.warn("[Meta] ad accounts:", e?.message);
    }
  }
  await applyAccountLimit(ownerId);
  const def = conn!.defaultAdAccountId && adAccounts.some((a) => a.id === conn!.defaultAdAccountId) ? conn!.defaultAdAccountId : adAccounts[0]?.id || null;
  await MetaConnection.updateOne({ userId: ownerId }, { $set: { adAccounts, defaultAdAccountId: def, lastSyncedAt: new Date() } });
  return { pages: pages.filter((p) => !removed.has(p.id)).length, adAccounts: adAccounts.length };
}

/** Disconnects one Page or Instagram account. The Facebook login and the other accounts stay. Null when it isn't connected. */
export async function disconnectAccount(ownerId: string, accountId: string) {
  const acc = await MetaSocialAccount.findOne({ userId: ownerId, accountId });
  if (!acc) return null;
  // Remembered first, so a Refresh at the same moment can't bring it back
  if (!acc.igLoginId) await MetaConnection.updateOne({ userId: ownerId }, { $addToSet: { removedAccounts: accountId } });
  await MetaSocialAccount.deleteOne({ _id: acc._id });
  await applyAccountLimit(ownerId);
  return acc;
}

/** Removes the Facebook login and its accounts. Instagram accounts connected on their own stay, unless `all`. */
export async function disconnect(ownerId: string, all = false) {
  const conn = await MetaConnection.findOne({ userId: ownerId });
  if (conn) {
    try {
      await graph("/me/permissions", { token: unseal(conn.accessToken), method: "DELETE" });
    } catch {
      /* the token may already be dead; removing our copy is what matters */
    }
  }
  await Promise.all([MetaConnection.deleteOne({ userId: ownerId }), MetaSocialAccount.deleteMany({ userId: ownerId, ...(all ? {} : { igLoginId: null }) })]);
}

// ---------------------------------------------------------------------------
// Webhook signature
// ---------------------------------------------------------------------------

/** The app that sent this webhook, or null when nobody's secret fits. */
export async function verifySignature(raw: string, header: string | null): Promise<string | null> {
  return header?.startsWith("sha256=") ? appThatSigned(raw, Buffer.from(header.slice(7), "hex")) : null;
}

/** A client's app may only send news about Pages that were connected through that app. */
export async function appMaySend(appId: string, accountId: string) {
  if (appId === allchatAppId()) return true;
  const accounts = await MetaSocialAccount.find({ $or: [{ accountId }, { pageId: accountId }] }).select("accessToken").lean();
  return accounts.some((a) => appOfSealed(a.accessToken) === appId);
}

// ---------------------------------------------------------------------------
// Small helpers shared by pages
// ---------------------------------------------------------------------------

export { IG_CAPTION_MAX, IG_HASHTAG_MAX } from "@/lib/ig-limits";

export function hashtagCount(text: string) {
  return (text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length;
}

export function publicAccount(a: any) {
  return {
    id: a.accountId,
    platform: a.platform,
    pageId: a.pageId,
    instagramOnly: !!a.igLoginId,
    name: a.name,
    username: a.username,
    picture: a.picture,
    category: a.category,
    followers: a.followers,
    mediaCount: a.mediaCount,
    webhookSubscribed: a.webhookSubscribed,
    enabled: a.enabled,
    status: a.status,
    lastError: a.lastError,
  };
}
