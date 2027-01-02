/* eslint-disable @typescript-eslint/no-explicit-any */
import SocialConversation from "@/models/SocialConversation";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { metaRoute, requirePage } from "@/lib/meta-social";
import { replyWindow } from "@/lib/meta-inbox";

export const runtime = "nodejs";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Conversation list. ?platform=facebook|instagram &accountId= &status=open|done|unread &q= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/inbox", "/social/messenger", "/social/sales");
  const u = new URL(req.url);
  const q: any = { userId: actor.ownerId };
  const platform = u.searchParams.get("platform");
  if (platform === "facebook" || platform === "instagram") q.platform = platform;
  const accountId = u.searchParams.get("accountId");
  if (accountId) q.accountId = accountId;
  const status = u.searchParams.get("status");
  if (status === "open" || status === "done") q.status = status;
  if (status === "unread") q.unread = { $gt: 0 };
  const search = (u.searchParams.get("q") || "").trim().slice(0, 60);
  if (search) q.$or = [{ participantName: new RegExp(esc(search), "i") }, { participantUsername: new RegExp(esc(search), "i") }, { lastMessage: new RegExp(esc(search), "i") }];

  const [rows, accounts, unreadTotal] = await Promise.all([
    SocialConversation.find(q).sort({ lastMessageAt: -1 }).limit(200).lean(),
    MetaSocialAccount.find({ userId: actor.ownerId }).select("accountId platform name username picture").lean(),
    SocialConversation.countDocuments({ userId: actor.ownerId, unread: { $gt: 0 } }),
  ]);
  const accMap = new Map(accounts.map((a) => [a.accountId, a]));
  return Response.json({
    unreadTotal,
    conversations: rows.map((c) => {
      const a: any = accMap.get(c.accountId);
      return {
        ...c,
        id: String(c._id),
        accountName: a ? (a.username ? `@${a.username}` : a.name) : "",
        accountPicture: a?.picture || "",
        window: replyWindow(c.lastInboundAt),
      };
    }),
  });
});
