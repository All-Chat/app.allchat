/* eslint-disable @typescript-eslint/no-explicit-any */
import { handOver } from "@/lib/work/hand-over";
import { TelegramBroadcast, TelegramChat } from "@/models/Telegram";
import { tgRoute, requireBot, requireLimit, countUsage, TgError } from "@/lib/telegram";
import { parseBroadcastInput, broadcastView, parseWhen } from "@/lib/telegram-broadcast";

export const runtime = "nodejs";
export const maxDuration = 800;

/** Drafts, scheduled and sent broadcasts + how many people a new one would reach. */
export const GET = tgRoute(
  async (actor) => {
    const bot = await requireBot(actor.ownerId);
    const [list, reach] = await Promise.all([
      TelegramBroadcast.find({ userId: actor.ownerId, botId: bot.botId }).sort({ createdAt: -1 }).limit(100).lean(),
      TelegramChat.countDocuments({ userId: actor.ownerId, botId: bot.botId, type: "private", blocked: false }),
    ]);
    return Response.json({ broadcasts: list.map(broadcastView), reach });
  },
  { pages: ["/telegram/broadcasts"] }
);

/**
 * New broadcast. { action: "draft" | "send" | "schedule", text, media, buttons, scheduledAt }
 * Sending and scheduling count toward the plan's Telegram Broadcasts limit.
 */
export const POST = tgRoute(
  async (actor, req: Request) => {
    const bot: any = await requireBot(actor.ownerId);
    const body = await req.json().catch(() => ({}));
    const action = ["draft", "send", "schedule"].includes(body.action) ? body.action : "draft";
    const input = await parseBroadcastInput(body);
    const scheduledAt = action === "schedule" ? parseWhen(body.scheduledAt) : null;

    if (action !== "draft") {
      if (await TelegramBroadcast.exists({ userId: actor.ownerId, status: "sending" }) && action === "send")
        throw new TgError("A broadcast is still sending. Wait for it to finish, or save this one as a draft.", 409);
      const reach = await TelegramChat.countDocuments({ userId: actor.ownerId, botId: bot.botId, type: "private", blocked: false });
      if (!reach && action === "send") throw new TgError("Nobody has started your bot yet. Share your bot link first.");
      await requireLimit(actor.ownerId, "telegramBroadcasts");
    }

    const b: any = await TelegramBroadcast.create({
      userId: actor.ownerId,
      botId: bot.botId,
      text: input.text,
      media: input.media || undefined,
      buttons: input.buttons,
      clicks: input.buttons.map(() => 0),
      // "Send" = due now: the Telegram worker starts it at once
      status: action === "draft" ? "draft" : "scheduled",
      scheduledAt: action === "send" ? new Date() : scheduledAt,
      createdBy: actor.actorId,
      createdByName: actor.actorName,
    });
    if (action !== "draft") countUsage(actor.ownerId, "telegramBroadcasts");
    if (action === "send") await handOver("telegram", "broadcast", { id: String(b._id) }, `tg:${b._id}`);
    return Response.json({ success: true, broadcast: broadcastView(b) });
  },
  { pages: ["/telegram/broadcasts"] }
);
