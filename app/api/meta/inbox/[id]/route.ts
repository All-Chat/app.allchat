/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import Agent from "@/models/Agent";
import SocialConversation from "@/models/SocialConversation";
import SocialMessage from "@/models/SocialMessage";
import { metaRoute, MetaError, requirePage, requireCan, requireLimit, countUsage } from "@/lib/meta-social";
import { replyWindow, sendReply } from "@/lib/meta-inbox";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function conv(ownerId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new MetaError("Conversation not found", 404);
  const c = await SocialConversation.findOne({ _id: id, userId: ownerId });
  if (!c) throw new MetaError("Conversation not found", 404);
  return c;
}

/** Messages of a thread (oldest first). Opening it marks it read. */
export const GET = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/inbox");
  const c = await conv(actor.ownerId, (await params).id);
  const before = new URL(req.url).searchParams.get("before");
  const q: any = { conversationId: String(c._id) };
  if (before) q.timestamp = { $lt: new Date(before) };
  const msgs = await SocialMessage.find(q).sort({ timestamp: -1 }).limit(60).lean();
  if (c.unread) await SocialConversation.updateOne({ _id: c._id }, { $set: { unread: 0 } });
  const agent = await Agent.exists({ userId: actor.ownerId, active: true, [`channels.${c.platform}`]: true });
  return Response.json({
    aiActive: !!agent,
    conversation: { ...c.toObject(), id: String(c._id), unread: 0, window: replyWindow(c.lastInboundAt) },
    messages: msgs.reverse(),
    hasMore: msgs.length === 60,
  });
});

/** Send a reply. { text } or { imageUrl } */
export const POST = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/inbox");
  await requireCan(actor, "engage");
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const text = String(b.text || "").trim();
  const imageUrl = typeof b.imageUrl === "string" && /^https:\/\//.test(b.imageUrl) ? b.imageUrl : undefined;
  if (!text && !imageUrl) throw new MetaError("Type a message first.");
  if (text.length > 2000) throw new MetaError("Messages can be at most 2000 characters.");
  await requireLimit(actor.ownerId, "socialReplies");
  try {
    const m = await sendReply(id, actor.ownerId, text, { id: actor.actorId, name: actor.actorName }, imageUrl);
    countUsage(actor.ownerId, "socialReplies");
    return Response.json({ success: true, message: m });
  } catch (e: any) {
    if (e?.saved) return Response.json({ error: e.message, message: e.saved }, { status: 400 });
    throw e;
  }
});

/** { status: "open" | "done" }, { markUnread } or { aiPaused } */
export const PATCH = metaRoute(async (actor, req: Request, { params }: Ctx) => {
  requirePage(actor, "/social/inbox");
  await requireCan(actor, "engage");
  const c = await conv(actor.ownerId, (await params).id);
  const b = await req.json().catch(() => ({}));
  if (b.status === "open" || b.status === "done") c.status = b.status;
  if (typeof b.aiPaused === "boolean") c.aiPaused = b.aiPaused;
  if (b.markUnread) c.unread = Math.max(1, c.unread);
  await c.save();
  return Response.json({ success: true });
});
