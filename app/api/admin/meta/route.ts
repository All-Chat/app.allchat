/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { isAdminRequest } from "@/lib/platform-admin-server";
import { META_SCOPES, disconnect, oauthRedirectUri, appBaseUrl } from "@/lib/meta-social";
import { logActivity } from "@/lib/activity";
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import SocialPost from "@/models/SocialPost";
import SocialConversation from "@/models/SocialConversation";
import MetaLead from "@/models/MetaLead";

export const runtime = "nodejs";

async function admin() {
  await connectDB();
  return (await isAdminRequest()) ? getServerSession(authOptions) : null;
}

/** A customer's Facebook / Instagram connection, for the admin panel. ?userId= */
export async function GET(req: Request) {
  if (!(await admin())) return Response.json({ error: "Admin access required" }, { status: 403 });
  const userId = new URL(req.url).searchParams.get("userId") || "";
  if (!mongoose.isValidObjectId(userId)) return Response.json({ error: "Bad userId" }, { status: 400 });

  const conn: any = await MetaConnection.findOne({ userId, status: { $ne: "DISCONNECTED" } }).lean();
  const since30 = new Date(Date.now() - 30 * 86400000);
  const [accounts, posts30, scheduled, convs, leads, leads30] = await Promise.all([
    MetaSocialAccount.find({ userId }).select("platform name username enabled status webhookSubscribed followers lastError").lean(),
    SocialPost.countDocuments({ userId, status: { $in: ["published", "partial"] }, publishedAt: { $gte: since30 } }),
    SocialPost.countDocuments({ userId, status: "scheduled" }),
    SocialConversation.countDocuments({ userId }),
    MetaLead.countDocuments({ userId }),
    MetaLead.countDocuments({ userId, createdTime: { $gte: since30 } }),
  ]);
  const granted: string[] = conn?.scopes || [];
  return Response.json({
    connected: !!conn || accounts.length > 0,
    connection: conn
      ? {
          status: conn.status,
          fbUserName: conn.fbUserName,
          connectedAt: conn.createdAt,
          lastSyncedAt: conn.lastSyncedAt,
          tokenExpiresAt: conn.tokenExpiresAt,
          lastError: conn.lastError,
          adAccounts: (conn.adAccounts || []).map((a: any) => ({ id: a.id, name: a.name, currency: a.currency, status: a.status })),
          team: conn.team || {},
          whatsappToLeads: !!conn.leadSync?.whatsapp?.enabled,
          missingPermissions: META_SCOPES.filter((s) => !granted.includes(s.scope)).map((s) => s.scope),
          grantedCount: granted.length,
        }
      : null,
    accounts,
    stats: { posts30, scheduled, conversations: convs, leads, leads30 },
    setup: {
      redirectUri: oauthRedirectUri(),
      webhookUrl: `${appBaseUrl()}/api/meta/webhook`,
      deauthorizeUrl: `${appBaseUrl()}/api/meta/deauthorize`,
      dataDeletionUrl: `${appBaseUrl()}/api/meta/data-deletion`,
    },
  });
}

/** Disconnect a customer's Facebook (tokens and accounts removed; their leads, messages and posts stay). */
export async function DELETE(req: Request) {
  const session = await admin();
  if (!session) return Response.json({ error: "Admin access required" }, { status: 403 });
  const userId = new URL(req.url).searchParams.get("userId") || "";
  if (!mongoose.isValidObjectId(userId)) return Response.json({ error: "Bad userId" }, { status: 400 });
  await disconnect(userId, true);
  logActivity({ userId, type: "integration", status: "info", message: `Facebook & Instagram disconnected by the AllChat admin`, actorName: session.user?.name || "admin" });
  return Response.json({ success: true });
}
