/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Meta's required callbacks:
 *  - Deauthorize: the person removed AllChat in their Facebook settings → forget their tokens.
 *  - Data deletion: the person asked Facebook to delete their data → delete everything AllChat
 *    received from Meta through their login.
 * Both arrive as a `signed_request` signed with the app secret.
 */
import crypto from "crypto";
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import SocialConversation from "@/models/SocialConversation";
import SocialMessage from "@/models/SocialMessage";
import SocialPost from "@/models/SocialPost";
import MetaLead from "@/models/MetaLead";
import MetaPaymentMethod from "@/models/MetaPaymentMethod";
import MetaDeletionRequest from "@/models/MetaDeletionRequest";
import { appOfSealed } from "@/lib/meta-social";
import { appThatSigned } from "@/lib/meta-app";
import { logActivity } from "@/lib/activity";

const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/** Returns the payload of a valid signed_request and the app that sent it, or null. */
export async function parseSignedRequest(signed: string | null | undefined): Promise<{ user_id?: string; algorithm?: string; issued_at?: number; appId: string } | null> {
  if (!signed || !signed.includes(".")) return null;
  const [sig, payload] = signed.split(".", 2);
  const appId = await appThatSigned(payload, b64url(sig));
  if (!appId) return null;
  try {
    const data = JSON.parse(b64url(payload).toString("utf8"));
    if (String(data.algorithm || "").toUpperCase() !== "HMAC-SHA256") return null;
    return { ...data, appId };
  } catch {
    return null;
  }
}

/** Reads signed_request from a form or JSON body. */
export async function readSignedRequest(req: Request) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const j = await req.json().catch(() => ({}));
    return j?.signed_request as string | undefined;
  }
  const text = await req.text();
  return new URLSearchParams(text).get("signed_request") || undefined;
}

export const newConfirmationCode = () => `AC-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

/** Accounts this person connected through this app. Another app can't touch them. */
async function connectedWith(fbUserId: string, appId: string): Promise<string[]> {
  const conns = await MetaConnection.find({ fbUserId }).select("userId accessToken").lean();
  return conns.filter((c) => appOfSealed(c.accessToken) === appId).map((c) => c.userId);
}

/** Instagram accounts this login connected on their own, without a Facebook Page. */
async function instagramOf(loginId: string, appId: string) {
  const list = await MetaSocialAccount.find({ igLoginId: loginId }).select("userId accountId accessToken").lean();
  return list.filter((a) => appOfSealed(a.accessToken) === appId);
}

/** Remove AllChat's access tokens for this Facebook user (posting, inbox and ads stop). */
export async function forgetTokens(fbUserId: string, appId: string) {
  const ownerIds = await connectedWith(fbUserId, appId);
  const alone = await instagramOf(fbUserId, appId);
  if (alone.length) await MetaSocialAccount.deleteMany({ _id: { $in: alone.map((a) => a._id) } });
  if (ownerIds.length) {
    await Promise.all([MetaConnection.deleteMany({ userId: { $in: ownerIds } }), MetaSocialAccount.deleteMany({ userId: { $in: ownerIds }, igLoginId: null })]);
    for (const id of ownerIds)
      logActivity({ userId: id, type: "integration", status: "info", message: "Facebook access was removed from the Facebook side (deauthorized). Reconnect to use Meta features again." });
  }
  return [...new Set([...ownerIds, ...alone.map((a) => a.userId)])];
}

/** Delete everything AllChat stored from Meta for this Facebook user's AllChat account(s). */
export async function deleteMetaData(fbUserId: string, appId: string) {
  const ownerIds = await connectedWith(fbUserId, appId);
  const counts: Record<string, number> = {};
  const alone = await instagramOf(fbUserId, appId);
  for (const a of alone) {
    const q = { userId: a.userId, accountId: a.accountId };
    const [b, c, d] = await Promise.all([
      SocialConversation.deleteMany(q),
      SocialMessage.deleteMany(q),
      // Posts that went only to this account
      SocialPost.deleteMany({ userId: a.userId, "targets.accountId": a.accountId, targets: { $not: { $elemMatch: { accountId: { $ne: a.accountId } } } } }),
    ]);
    await MetaSocialAccount.deleteOne({ _id: a._id });
    counts.instagramAccounts = (counts.instagramAccounts || 0) + 1;
    counts.instagramConversations = (counts.instagramConversations || 0) + b.deletedCount;
    counts.instagramMessages = (counts.instagramMessages || 0) + c.deletedCount;
    counts.instagramPosts = (counts.instagramPosts || 0) + d.deletedCount;
  }
  if (ownerIds.length) {
    const q = { userId: { $in: ownerIds } };
    const [a, b, c, d, e, f, g] = await Promise.all([
      MetaConnection.deleteMany(q),
      MetaSocialAccount.deleteMany(q),
      SocialConversation.deleteMany(q),
      SocialMessage.deleteMany(q),
      SocialPost.deleteMany(q),
      MetaLead.deleteMany(q),
      MetaPaymentMethod.deleteMany(q),
    ]);
    Object.assign(counts, {
      connections: a.deletedCount,
      accounts: b.deletedCount,
      conversations: c.deletedCount,
      messages: d.deletedCount,
      posts: e.deletedCount,
      leads: f.deletedCount,
      paymentMethods: g.deletedCount,
    });
    for (const id of ownerIds)
      logActivity({ userId: id, type: "integration", status: "info", message: "All Facebook & Instagram data was deleted at the person's request through Facebook." });
  }
  return { ownerIds: [...new Set([...ownerIds, ...alone.map((a) => a.userId)])], counts };
}

export async function recordRequest(kind: "deletion" | "deauthorize", fbUserId: string, run: () => Promise<{ ownerIds: string[]; counts?: Record<string, number> }>) {
  const code = newConfirmationCode();
  const doc = await MetaDeletionRequest.create({ code, kind, fbUserId });
  try {
    const r = await run();
    await MetaDeletionRequest.updateOne({ _id: doc._id }, { $set: { status: "completed", ownerIds: r.ownerIds, counts: r.counts || {}, completedAt: new Date() } });
  } catch (e: any) {
    await MetaDeletionRequest.updateOne({ _id: doc._id }, { $set: { status: "failed", error: e?.message || "failed" } });
  }
  return code;
}
