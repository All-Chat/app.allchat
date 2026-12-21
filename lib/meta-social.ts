/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Facebook Pages, Instagram, Meta Ads and Lead Ads for AllChat.
 *
 * - One Facebook login per AllChat account (the tenant owner; sub-users share it).
 * - Tokens are stored encrypted and never sent to the browser.
 * - Every Graph call carries appsecret_proof.
 */
import crypto from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { encryptSecret, decryptSecret } from "@/lib/totp";
import User from "@/models/User";
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount, { IMetaSocialAccount } from "@/models/MetaSocialAccount";

export const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || process.env.META_GRAPH_VERSION || "v24.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** Permissions asked for at login. Each one needs Advanced Access (App Review) for other businesses. */
export const META_SCOPES: { scope: string; label: string; area: "Facebook" | "Instagram" | "Ads" | "Leads" | "Business" }[] = [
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
  { scope: "business_management", label: "Read Business Manager assets", area: "Business" },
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

export function appCreds() {
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "";
  const appSecret = process.env.META_APP_SECRET || "";
  if (!appId || !appSecret) throw new MetaError("META_APP_ID / META_APP_SECRET are missing in .env.local", 500);
  return { appId, appSecret };
}

export function appBaseUrl() {
  // The dashboard's own domain (where people are signed in): the Facebook login must come back to it.
  return (process.env.META_PUBLIC_URL || process.env.NEXTAUTH_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export const oauthRedirectUri = () => `${appBaseUrl()}/api/meta/auth/callback`;

function proof(token: string) {
  const { appSecret } = appCreds();
  return crypto.createHmac("sha256", appSecret).update(token).digest("hex");
}

type GraphOpts = {
  token?: string;
  method?: "GET" | "POST" | "DELETE";
  params?: Record<string, any>;
  body?: Record<string, any>;
};

/** Call the Graph API. Objects/arrays in params/body are sent as JSON strings, as Meta expects. */
export async function graph<T = any>(path: string, opts: GraphOpts = {}): Promise<T> {
  const { token, method = "GET", params = {}, body } = opts;
  const url = new URL(path.startsWith("http") ? path : `${GRAPH}${path.startsWith("/") ? "" : "/"}${path}`);
  const enc = (v: any) => (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, enc(v));
  if (token) {
    url.searchParams.set("access_token", token);
    url.searchParams.set("appsecret_proof", proof(token));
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
    data = text ? JSON.parse(text) : {};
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

export const seal = (t: string) => encryptSecret(t);
export const unseal = (t: string) => decryptSecret(t);

// ---------------------------------------------------------------------------
// Who is asking
// ---------------------------------------------------------------------------

export type MetaActor = { ownerId: string; actorId: string; actorName: string; isOwner: boolean };

/** Session user, and the account that owns the Meta connection (sub-users use their tenant owner's). */
export async function getMetaActor(): Promise<MetaActor | null> {
  const [, session] = await Promise.all([connectDB(), getServerSession(authOptions)]);
  const actorId = session?.user?.id;
  if (!actorId) return null;
  const me: any = await User.findById(actorId).select("name parentTenantId").lean();
  if (!me) return null;
  let ownerId = String(actorId);
  if (me.parentTenantId) {
    const owner: any =
      (await User.findOne({ tenantId: me.parentTenantId, isTenant: true }).select("_id").lean()) ||
      (await User.findOne({ tenantId: me.parentTenantId }).select("_id").lean());
    if (owner?._id) ownerId = String(owner._id);
  }
  return { ownerId, actorId: String(actorId), actorName: me.name || "", isOwner: ownerId === String(actorId) };
}

/** Wrap a route: 401 when signed out, Meta errors become JSON with the right status. */
export function metaRoute<A extends any[]>(fn: (actor: MetaActor, ...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      const actor = await getMetaActor();
      if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });
      return await fn(actor, ...args);
    } catch (err: any) {
      if (err instanceof MetaError) {
        if (err.tokenInvalid) {
          // Page tokens never expire, the user token does after ~60 days. Only the dead
          // user token marks the connection expired (that stops Ads + Refresh, not posting).
          const actor = await getMetaActor().catch(() => null);
          const userDead = actor ? !(await userTokenAlive(actor.ownerId)) : false;
          if (actor && userDead) await MetaConnection.updateOne({ userId: actor.ownerId }, { status: "EXPIRED", lastError: err.message }).catch(() => {});
          return Response.json(
            {
              error: userDead
                ? "Your Facebook login has expired. Click Reconnect in Social Media → Connected Accounts (takes one click, nothing is lost)."
                : "Facebook no longer lets AllChat use this Page or Instagram account (password changed, access removed or admin role lost). Reconnect in Social Media → Connected Accounts.",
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

export function loginUrl(state: string) {
  const { appId } = appCreds();
  const u = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  u.searchParams.set("client_id", appId);
  u.searchParams.set("redirect_uri", oauthRedirectUri());
  u.searchParams.set("state", state);
  u.searchParams.set("response_type", "code");
  if (process.env.META_SOCIAL_CONFIG_ID) u.searchParams.set("config_id", process.env.META_SOCIAL_CONFIG_ID);
  else u.searchParams.set("scope", META_SCOPES.map((s) => s.scope).join(","));
  u.searchParams.set("auth_type", "rerequest");
  return u.toString();
}

export async function exchangeCode(code: string) {
  const { appId, appSecret } = appCreds();
  const short = await graph<{ access_token: string }>("/oauth/access_token", {
    params: { client_id: appId, client_secret: appSecret, redirect_uri: oauthRedirectUri(), code },
  });
  const long = await graph<{ access_token: string; expires_in?: number }>("/oauth/access_token", {
    params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: short.access_token },
  });
  return { token: long.access_token, expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null };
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
  const pages = await graphAll("/me/accounts", { token, params: { fields: PAGE_FIELDS, limit: 100 } }, 300);

  const seen: string[] = [];
  for (const p of pages) {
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
    await MetaSocialAccount.updateOne(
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
    const ig = p.instagram_business_account;
    if (ig?.id) {
      seen.push(`instagram:${ig.id}`);
      await MetaSocialAccount.updateOne(
        { userId: ownerId, platform: "instagram", accountId: ig.id },
        {
          $set: {
            pageId: p.id,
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
  const existing = await MetaSocialAccount.find({ userId: ownerId }).select("platform accountId").lean();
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
  const def = conn!.defaultAdAccountId && adAccounts.some((a) => a.id === conn!.defaultAdAccountId) ? conn!.defaultAdAccountId : adAccounts[0]?.id || null;
  await MetaConnection.updateOne({ userId: ownerId }, { $set: { adAccounts, defaultAdAccountId: def, lastSyncedAt: new Date() } });
  return { pages: pages.length, adAccounts: adAccounts.length };
}

export async function disconnect(ownerId: string) {
  const conn = await MetaConnection.findOne({ userId: ownerId });
  if (conn) {
    try {
      await graph("/me/permissions", { token: unseal(conn.accessToken), method: "DELETE" });
    } catch {
      /* the token may already be dead; removing our copy is what matters */
    }
  }
  await Promise.all([MetaConnection.deleteOne({ userId: ownerId }), MetaSocialAccount.deleteMany({ userId: ownerId })]);
}

// ---------------------------------------------------------------------------
// Webhook signature
// ---------------------------------------------------------------------------

export function verifySignature(raw: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  const { appSecret } = appCreds();
  const expected = crypto.createHmac("sha256", appSecret).update(raw).digest("hex");
  const a = Buffer.from(header.slice(7), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Small helpers shared by pages
// ---------------------------------------------------------------------------

export const IG_CAPTION_MAX = 2200;
export const IG_HASHTAG_MAX = 30;

export function hashtagCount(text: string) {
  return (text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length;
}

export function publicAccount(a: any) {
  return {
    id: a.accountId,
    platform: a.platform,
    pageId: a.pageId,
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
