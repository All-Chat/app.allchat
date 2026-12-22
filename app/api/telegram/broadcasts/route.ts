/* eslint-disable @typescript-eslint/no-explicit-any */
import { after } from "next/server";
import { TelegramBroadcast, TelegramChat } from "@/models/Telegram";
import { tgRoute, requireBot, requireLimit, countUsage, sendText, TgError } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 800;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function view(b: any) {
  return {
    id: String(b._id),
    text: b.text,
    status: b.status,
    total: b.total,
    sent: b.sent,
    failed: b.failed,
    blocked: b.blocked,
    createdByName: b.createdByName || "",
    createdAt: b.createdAt,
    finishedAt: b.finishedAt,
  };
}

/** Past broadcasts + how many people a new one would reach. */
export const GET = tgRoute(
  async (actor) => {
    const bot = await requireBot(actor.ownerId);
    const [list, reach] = await Promise.all([
      TelegramBroadcast.find({ userId: actor.ownerId, botId: bot.botId }).sort({ createdAt: -1 }).limit(50).lean(),
      TelegramChat.countDocuments({ userId: actor.ownerId, botId: bot.botId, type: "private", blocked: false }),
    ]);
    return Response.json({ broadcasts: list.map(view), reach });
  },
  { pages: ["/telegram/broadcasts"] }
);

/**
 * Send one message to everyone who has started the bot (private chats, not blocked).
 * Runs after the answer is sent, at ~20 messages a second (Telegram's limit is about 30).
 */
export const POST = tgRoute(
  async (actor, req: Request) => {
    const bot: any = await requireBot(actor.ownerId);
    const { text: raw } = await req.json().catch(() => ({}));
    const text = String(raw || "").trim();
    if (!text) throw new TgError("Type the message to send.");
    if (text.length > 4096) throw new TgError("Telegram messages can be up to 4096 characters.");
    if (await TelegramBroadcast.exists({ userId: actor.ownerId, status: "sending", createdAt: { $gt: new Date(Date.now() - 2 * 3600 * 1000) } })) throw new TgError("A broadcast is still sending. Wait for it to finish.", 409);

    const chats = await TelegramChat.find({ userId: actor.ownerId, botId: bot.botId, type: "private", blocked: false }).select("_id chatId").lean();
    if (!chats.length) throw new TgError("Nobody has started your bot yet. Share your bot link first.");
    await requireLimit(actor.ownerId, "telegramBroadcasts");

    const b: any = await TelegramBroadcast.create({
      userId: actor.ownerId,
      botId: bot.botId,
      text,
      total: chats.length,
      createdBy: actor.actorId,
      createdByName: actor.actorName,
    });
    countUsage(actor.ownerId, "telegramBroadcasts");

    after(async () => {
      let sent = 0;
      let failed = 0;
      let blocked = 0;
      try {
        for (let i = 0; i < chats.length; i++) {
          const chat = chats[i];
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const r = await sendText(bot, chat, text, { id: actor.actorId, name: actor.actorName, broadcastId: b._id });
              if (r.ok) sent++;
              else if (r.blocked) blocked++;
              else failed++;
              break;
            } catch (e: any) {
              // Too many requests: wait as long as Telegram asks, then try again
              if (e instanceof TgError && e.code === 429 && attempt < 2) {
                await sleep(((e.retryAfter || 3) + 1) * 1000);
                continue;
              }
              failed++;
              break;
            }
          }
          if (i % 20 === 19) await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { sent, failed, blocked } });
          await sleep(50);
        }
        await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { sent, failed, blocked, status: "done", finishedAt: new Date() } });
      } catch (err: any) {
        console.error("[Telegram broadcast]", err?.message || err);
        await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { sent, failed, blocked, status: "failed", finishedAt: new Date() } }).catch(() => {});
      }
    });

    return Response.json({ success: true, broadcast: view(b) });
  },
  { pages: ["/telegram/broadcasts"] }
);
