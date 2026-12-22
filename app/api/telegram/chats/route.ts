import { TelegramChat } from "@/models/Telegram";
import { tgRoute, requireBot, chatView, TG_PAGES } from "@/lib/telegram";

export const runtime = "nodejs";

/** People who messaged the bot, newest first. ?q= searches name / username. ?filter=unread|blocked */
export const GET = tgRoute(
  async (actor, req: Request) => {
    const bot = await requireBot(actor.ownerId);
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim().slice(0, 60);
    const filter = url.searchParams.get("filter");
    const where: Record<string, unknown> = { userId: actor.ownerId, botId: bot.botId };
    if (filter === "unread") where.unread = { $gt: 0 };
    if (filter === "blocked") where.blocked = true;
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      where.$or = [{ firstName: rx }, { lastName: rx }, { username: rx }, { title: rx }, { lastText: rx }];
    }
    const chats = await TelegramChat.find(where).sort({ lastMessageAt: -1 }).limit(300).lean();
    return Response.json({ chats: chats.map(chatView) });
  },
  { pages: [...TG_PAGES] }
);
