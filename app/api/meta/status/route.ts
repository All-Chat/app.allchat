/* eslint-disable @typescript-eslint/no-explicit-any */
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, META_SCOPES, publicAccount, syncAssets, refreshInstagramLogins, appCreds, disconnect, disconnectAccount, MetaError, oauthRedirectUri, appBaseUrl, TEAM_DEFAULTS, canDo, pageAllowed, applyAccountLimit } from "@/lib/meta-social";
import { logActivity } from "@/lib/activity";
import { isPlatformAdmin } from "@/lib/platform-admin";

export const runtime = "nodejs";

/** Connection, accounts and permissions. Used by every Meta page to know what is available. */
export const GET = metaRoute(async (actor) => {
  const saved: any = await MetaConnection.findOne({ userId: actor.ownerId }).lean();
  const conn = saved?.status === "DISCONNECTED" ? null : saved; // that one only keeps the team rules
  const accounts = await MetaSocialAccount.find({ userId: actor.ownerId }).sort({ platform: 1, name: 1 }).lean();
  const granted: string[] = conn?.scopes || [];
  const team = { ...TEAM_DEFAULTS, ...(saved?.team || {}) };
  const instagramOnly = accounts.some((a) => a.igLoginId);
  const instagramLogin = await appCreds(actor.ownerId).then((a) => !!a.igConfigId, () => false);
  const allowed = (p: string) => pageAllowed(actor, p);
  // Developer details (redirect URI, webhook, callbacks) are only for the AllChat platform admin
  const platformAdmin = isPlatformAdmin(actor.actorName);
  return Response.json({
    isPlatformAdmin: platformAdmin,
    team,
    can: {
      publish: actor.isOwner || team.publish,
      engage: actor.isOwner || team.engage,
      manageAds: actor.isOwner || team.manageAds,
      manageLeads: actor.isOwner || team.manageLeads,
      billing: actor.isOwner && allowed("/meta-ads/billing"),
    },
    connected: !!conn || instagramOnly,
    facebook: !!conn,
    instagramLogin,
    status: conn?.status || (instagramOnly ? "CONNECTED" : null),
    isOwner: actor.isOwner,
    user: conn ? { name: conn.fbUserName, picture: conn.fbUserPicture, id: conn.fbUserId } : null,
    tokenExpiresAt: conn?.tokenExpiresAt || null,
    lastSyncedAt: conn?.lastSyncedAt || null,
    lastError: conn?.lastError || null,
    accounts: accounts.map(publicAccount),
    adAccounts: conn?.adAccounts || [],
    defaultAdAccountId: conn?.defaultAdAccountId || null,
    // Everything Facebook granted: AllChat's list first, then any other permission on the login (e.g. public_profile)
    permissions: [
      ...META_SCOPES.filter((s) => !s.extra || granted.includes(s.scope)).map((s) => ({ ...s, granted: granted.includes(s.scope) })),
      ...granted
        .filter((g) => !META_SCOPES.some((s) => s.scope === g))
        .map((g) => ({ scope: g, label: g === "public_profile" ? "Your public profile (name and picture)" : g.replace(/_/g, " "), area: "Other", granted: true })),
    ],
    grantedCount: granted.length,
    setup: platformAdmin
      ? {
      redirectUri: oauthRedirectUri(),
      webhookUrl: `${appBaseUrl()}/api/meta/webhook`,
      deauthorizeUrl: `${appBaseUrl()}/api/meta/deauthorize`,
      dataDeletionUrl: `${appBaseUrl()}/api/meta/data-deletion`,
      privacyUrl: `${appBaseUrl()}/privacy`,
      publicBase: appBaseUrl(),
      isLocalhost: /localhost|127\.0\.0\.1/.test(appBaseUrl()),
    }
      : null,
  });
});

/** Refresh Pages / IG / ad accounts from Meta. */
export const POST = metaRoute(async (actor) => {
  const instagram = await refreshInstagramLogins(actor.ownerId);
  if (instagram && !(await MetaConnection.exists({ userId: actor.ownerId, status: { $ne: "DISCONNECTED" } }))) return Response.json({ success: true, instagram });
  const r = await syncAssets(actor.ownerId);
  return Response.json({ success: true, ...r });
});

/** Turn an account on/off in AllChat, or pick the default ad account. */
export const PATCH = metaRoute(async (actor, req: Request) => {
  const body = await req.json().catch(() => ({}));
  if (body.team && typeof body.team === "object") {
    if (!actor.isOwner) throw new MetaError("Only the account owner can change team permissions.", 403);
    const team: Record<string, boolean> = {};
    for (const k of Object.keys(TEAM_DEFAULTS)) if (typeof body.team[k] === "boolean") team[`team.${k}`] = body.team[k];
    // Without a Facebook login there is no connection yet: make one that only keeps these rules
    await MetaConnection.updateOne(
      { userId: actor.ownerId },
      { $set: team, $setOnInsert: { status: "DISCONNECTED", fbUserId: "", accessToken: "" } },
      { upsert: true }
    );
  }
  if (body.defaultAdAccountId !== undefined) {
    if (!(await canDo(actor, "manageAds"))) throw new MetaError("The account owner hasn't allowed team members to change ad settings.", 403);
    const conn = await MetaConnection.findOne({ userId: actor.ownerId });
    if (!conn) throw new MetaError("Not connected", 412);
    if (!conn.adAccounts.some((a) => a.id === body.defaultAdAccountId)) throw new MetaError("Unknown ad account");
    conn.defaultAdAccountId = body.defaultAdAccountId;
    await conn.save();
  }
  if (body.accountId && typeof body.enabled === "boolean") {
    if (!actor.isOwner) throw new MetaError("Only the account owner can change this.", 403);
    if (body.enabled) {
      const lim = await applyAccountLimit(actor.ownerId);
      if (lim.capped && lim.count >= lim.max)
        throw new MetaError(`Your plan allows ${lim.max} connected Page(s) / Instagram account(s) at a time. Switch one off first, or ask your admin to raise the limit.`, 429);
    }
    await MetaSocialAccount.updateOne({ userId: actor.ownerId, accountId: String(body.accountId) }, { $set: { enabled: body.enabled, ...(body.enabled ? { lastError: null } : {}) } });
    await applyAccountLimit(actor.ownerId);
  }
  return Response.json({ success: true });
});

/** Disconnect Facebook, or with ?accountId= only that Page or Instagram account. */
export const DELETE = metaRoute(async (actor, req: Request) => {
  if (!actor.isOwner) throw new MetaError("Only the account owner can disconnect accounts.", 403);
  const accountId = new URL(req.url).searchParams.get("accountId");
  if (accountId) {
    const gone = await disconnectAccount(actor.ownerId, accountId);
    if (!gone) throw new MetaError("That account is not connected.", 404);
    logActivity({ userId: actor.actorId, type: "integration", status: "info", message: gone.platform === "instagram" ? `Disconnected Instagram @${gone.username || gone.name}` : `Disconnected Facebook Page ${gone.name}` });
    return Response.json({ success: true });
  }
  await disconnect(actor.ownerId);
  logActivity({ userId: actor.actorId, type: "integration", status: "info", message: "Disconnected Facebook & Instagram" });
  return Response.json({ success: true });
});
