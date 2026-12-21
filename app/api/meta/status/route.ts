/* eslint-disable @typescript-eslint/no-explicit-any */
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, META_SCOPES, publicAccount, syncAssets, disconnect, MetaError, oauthRedirectUri, appBaseUrl } from "@/lib/meta-social";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

/** Connection, accounts and permissions. Used by every Meta page to know what is available. */
export const GET = metaRoute(async (actor) => {
  const conn: any = await MetaConnection.findOne({ userId: actor.ownerId }).lean();
  const accounts = await MetaSocialAccount.find({ userId: actor.ownerId }).sort({ platform: 1, name: 1 }).lean();
  const granted: string[] = conn?.scopes || [];
  return Response.json({
    connected: !!conn && conn.status !== "DISCONNECTED",
    status: conn?.status || null,
    isOwner: actor.isOwner,
    user: conn ? { name: conn.fbUserName, picture: conn.fbUserPicture, id: conn.fbUserId } : null,
    tokenExpiresAt: conn?.tokenExpiresAt || null,
    lastSyncedAt: conn?.lastSyncedAt || null,
    lastError: conn?.lastError || null,
    accounts: accounts.map(publicAccount),
    adAccounts: conn?.adAccounts || [],
    defaultAdAccountId: conn?.defaultAdAccountId || null,
    permissions: META_SCOPES.map((s) => ({ ...s, granted: granted.includes(s.scope) })),
    setup: {
      redirectUri: oauthRedirectUri(),
      webhookUrl: `${appBaseUrl()}/api/meta/webhook`,
      publicBase: appBaseUrl(),
      isLocalhost: /localhost|127\.0\.0\.1/.test(appBaseUrl()),
    },
  });
});

/** Refresh Pages / IG / ad accounts from Meta. */
export const POST = metaRoute(async (actor) => {
  const r = await syncAssets(actor.ownerId);
  return Response.json({ success: true, ...r });
});

/** Turn an account on/off in AllChat, or pick the default ad account. */
export const PATCH = metaRoute(async (actor, req: Request) => {
  const body = await req.json().catch(() => ({}));
  if (body.defaultAdAccountId !== undefined) {
    const conn = await MetaConnection.findOne({ userId: actor.ownerId });
    if (!conn) throw new MetaError("Not connected", 412);
    if (!conn.adAccounts.some((a) => a.id === body.defaultAdAccountId)) throw new MetaError("Unknown ad account");
    conn.defaultAdAccountId = body.defaultAdAccountId;
    await conn.save();
  }
  if (body.accountId && typeof body.enabled === "boolean") {
    if (!actor.isOwner) throw new MetaError("Only the account owner can change this.", 403);
    await MetaSocialAccount.updateOne({ userId: actor.ownerId, accountId: String(body.accountId) }, { $set: { enabled: body.enabled } });
  }
  return Response.json({ success: true });
});

export const DELETE = metaRoute(async (actor) => {
  if (!actor.isOwner) throw new MetaError("Only the account owner can disconnect Facebook.", 403);
  await disconnect(actor.ownerId);
  logActivity({ userId: actor.actorId, type: "integration", status: "info", message: "Disconnected Facebook & Instagram" });
  return Response.json({ success: true });
});
