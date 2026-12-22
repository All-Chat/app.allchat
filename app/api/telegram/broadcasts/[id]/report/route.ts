/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { TelegramBroadcast, TelegramChat, TelegramMessage } from "@/models/Telegram";
import { tgRoute, TgError, chatName } from "@/lib/telegram";
import { broadcastView } from "@/lib/telegram-broadcast";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** A reply counts when the person writes back within 7 days of getting the broadcast. */
const REPLY_WINDOW = 7 * 86400 * 1000;

/**
 * Report for one broadcast: delivery numbers, button taps, replies (the first 5, earliest
 * first) and every recipient with their status. ?filter=all|delivered|failed|blocked|replied|tapped&q=&page=
 */
export const GET = tgRoute(
  async (actor, req: Request, { params }: Ctx) => {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) throw new TgError("Broadcast not found", 404);
    const b: any = await TelegramBroadcast.findOne({ _id: id, userId: actor.ownerId }).lean();
    if (!b) throw new TgError("Broadcast not found", 404);

    const u = new URL(req.url);
    const filter = u.searchParams.get("filter") || "all";
    const q = (u.searchParams.get("q") || "").trim().toLowerCase();
    const page = Math.max(1, Number(u.searchParams.get("page")) || 1);
    const repliesLimit = Math.min(50, Math.max(5, Number(u.searchParams.get("replies")) || 5));
    const PER = 50;

    // What was sent to whom
    const outs: any[] = await TelegramMessage.find({ broadcastId: b._id, direction: "out" }).select("chat status error createdAt").lean();
    const chatIds = outs.map((o) => o.chat);
    const [chats, taps] = await Promise.all([
      TelegramChat.find({ _id: { $in: chatIds } }).select("chatId firstName lastName username title blocked").lean(),
      TelegramMessage.find({ broadcastId: b._id, direction: "in" }).select("chat text createdAt").sort({ createdAt: 1 }).lean(),
    ]);
    const chatMap = new Map(chats.map((c: any) => [String(c._id), c]));
    const sentAt = new Map(outs.map((o) => [String(o.chat), new Date(o.createdAt).getTime()]));

    // Replies: messages people wrote after getting it (button taps are counted separately)
    const delivered = outs.filter((o) => o.status === "sent");
    const from = b.startedAt || b.createdAt;
    const incoming: any[] = delivered.length
      ? await TelegramMessage.find({
          chat: { $in: delivered.map((o) => o.chat) },
          direction: "in",
          broadcastId: null,
          createdAt: { $gte: from, $lte: new Date(new Date(from).getTime() + REPLY_WINDOW + 86400000) },
        })
          .select("chat kind text createdAt")
          .sort({ createdAt: 1 })
          .lean()
      : [];
    const firstReply = new Map<string, any>();
    const replyCount = new Map<string, number>();
    for (const m of incoming) {
      const k = String(m.chat);
      const t0 = sentAt.get(k) || 0;
      const t = new Date(m.createdAt).getTime();
      if (t < t0 || t > t0 + REPLY_WINDOW) continue;
      replyCount.set(k, (replyCount.get(k) || 0) + 1);
      if (!firstReply.has(k)) firstReply.set(k, m);
    }
    const tapByChat = new Map<string, any>();
    for (const t of taps) if (!tapByChat.has(String(t.chat))) tapByChat.set(String(t.chat), t);

    const person = (k: string) => {
      const c: any = chatMap.get(k);
      return { chatId: k, name: c ? chatName(c) : "Unknown", username: c?.username || "" };
    };

    const replies = [...firstReply.entries()]
      .sort((x, y) => new Date(x[1].createdAt).getTime() - new Date(y[1].createdAt).getTime())
      .map(([k, m]) => ({
        ...person(k),
        text: m.text || "",
        kind: m.kind,
        at: m.createdAt,
        afterSeconds: Math.max(0, Math.round((new Date(m.createdAt).getTime() - (sentAt.get(k) || 0)) / 1000)),
        more: (replyCount.get(k) || 1) - 1,
      }));

    // Every recipient
    let rows = outs.map((o) => {
      const k = String(o.chat);
      const r = firstReply.get(k);
      const tap = tapByChat.get(k);
      const blocked = o.status === "failed" && /blocked|stopped/i.test(o.error || "");
      return {
        ...person(k),
        status: o.status === "sent" ? "delivered" : blocked ? "blocked" : "failed",
        error: o.status === "sent" ? "" : o.error || "",
        sentAt: o.createdAt,
        replied: !!r,
        replyText: r?.text || "",
        replyAt: r?.createdAt || null,
        tapped: tap ? String(tap.text || "").replace(/^🔘\s*/, "") : "",
      };
    });
    const counts = {
      all: rows.length,
      delivered: rows.filter((r) => r.status === "delivered").length,
      failed: rows.filter((r) => r.status === "failed").length,
      blocked: rows.filter((r) => r.status === "blocked").length,
      replied: rows.filter((r) => r.replied).length,
      tapped: rows.filter((r) => r.tapped).length,
    };
    if (filter === "replied") rows = rows.filter((r) => r.replied);
    else if (filter === "tapped") rows = rows.filter((r) => r.tapped);
    else if (filter !== "all") rows = rows.filter((r) => r.status === filter);
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.username.toLowerCase().includes(q) || r.replyText.toLowerCase().includes(q));
    rows.sort((x, y) => Number(y.replied) - Number(x.replied) || new Date(x.sentAt).getTime() - new Date(y.sentAt).getTime());

    const avgReply = replies.length ? Math.round(replies.reduce((n, r) => n + r.afterSeconds, 0) / replies.length) : 0;
    const totalTaps = (b.clicks || []).reduce((n: number, x: number) => n + (x || 0), 0);

    return Response.json({
      broadcast: broadcastView(b),
      stats: {
        recipients: b.total || outs.length,
        attempted: outs.length,
        delivered: counts.delivered,
        failed: counts.failed,
        blocked: counts.blocked,
        replied: counts.replied,
        replyRate: counts.delivered ? Math.round((counts.replied / counts.delivered) * 1000) / 10 : 0,
        taps: totalTaps,
        tappedPeople: counts.tapped,
        avgReplySeconds: avgReply,
      },
      firstReplies: replies.slice(0, repliesLimit),
      totalReplies: replies.length,
      counts,
      recipients: rows.slice((page - 1) * PER, page * PER),
      page,
      pages: Math.max(1, Math.ceil(rows.length / PER)),
    });
  },
  { pages: ["/telegram/broadcasts"] }
);
