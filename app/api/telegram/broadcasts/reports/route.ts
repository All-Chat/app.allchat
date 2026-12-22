/* eslint-disable @typescript-eslint/no-explicit-any */
import { TelegramBroadcast, TelegramMessage } from "@/models/Telegram";
import { tgRoute, requireBot } from "@/lib/telegram";

export const runtime = "nodejs";

const DAY = 86400 * 1000;
const REPLY_WINDOW = 7 * DAY;

/**
 * All broadcasts together: totals, the best one, and one row per broadcast.
 * ?days=7|30|90|365|all (by when sending started)
 */
export const GET = tgRoute(
  async (actor, req: Request) => {
    const bot = await requireBot(actor.ownerId);
    const raw = new URL(req.url).searchParams.get("days") || "30";
    const days = raw === "all" ? 0 : Math.min(3650, Math.max(1, Number(raw) || 30));

    const q: any = { userId: actor.ownerId, botId: bot.botId, status: { $in: ["sending", "stopped", "done", "failed"] } };
    if (days) q.$or = [{ startedAt: { $gte: new Date(Date.now() - days * DAY) } }, { startedAt: null, createdAt: { $gte: new Date(Date.now() - days * DAY) } }];
    const list: any[] = await TelegramBroadcast.find(q).sort({ startedAt: -1, createdAt: -1 }).limit(200).lean();

    const rows = await Promise.all(
      list.map(async (b) => {
        const start = new Date(b.startedAt || b.createdAt);
        const delivered = await TelegramMessage.distinct("chat", { broadcastId: b._id, direction: "out", status: "sent" });
        const repliedChats = delivered.length
          ? await TelegramMessage.distinct("chat", {
              chat: { $in: delivered },
              direction: "in",
              broadcastId: null,
              createdAt: { $gte: start, $lte: new Date(start.getTime() + REPLY_WINDOW) },
            })
          : [];
        const taps = (b.clicks || []).reduce((n: number, x: number) => n + (x || 0), 0);
        const attempted = (b.sent || 0) + (b.failed || 0) + (b.blocked || 0);
        return {
          id: String(b._id),
          text: b.text || "",
          media: b.media?.kind ? { kind: b.media.kind, fileName: b.media.fileName } : null,
          buttons: (b.buttons || []).length,
          status: b.status,
          startedAt: b.startedAt || b.createdAt,
          createdByName: b.createdByName || "",
          recipients: b.total || attempted,
          delivered: b.sent || 0,
          blocked: b.blocked || 0,
          failed: b.failed || 0,
          replied: repliedChats.length,
          replyRate: b.sent ? Math.round((repliedChats.length / b.sent) * 1000) / 10 : 0,
          deliveryRate: attempted ? Math.round(((b.sent || 0) / attempted) * 1000) / 10 : 0,
          taps,
          edited: b.edit?.status === "done",
        };
      })
    );

    const sum = (k: keyof (typeof rows)[number]) => rows.reduce((n, r) => n + (Number(r[k]) || 0), 0);
    const delivered = sum("delivered");
    const attempted = delivered + sum("blocked") + sum("failed");
    const replied = sum("replied");
    const best = rows.filter((r) => r.delivered >= 5).sort((a, b) => b.replyRate - a.replyRate || b.replied - a.replied)[0] || null;

    return Response.json({
      days: days || "all",
      totals: {
        broadcasts: rows.length,
        recipients: sum("recipients"),
        delivered,
        deliveryRate: attempted ? Math.round((delivered / attempted) * 1000) / 10 : 0,
        replied,
        replyRate: delivered ? Math.round((replied / delivered) * 1000) / 10 : 0,
        taps: sum("taps"),
        blocked: sum("blocked"),
        failed: sum("failed"),
      },
      best,
      rows,
    });
  },
  { pages: ["/telegram/broadcasts"] }
);
