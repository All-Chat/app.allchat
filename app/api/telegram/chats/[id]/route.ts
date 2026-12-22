import mongoose from "mongoose";
import { TelegramChat, TelegramMessage } from "@/models/Telegram";
import { tgRoute, requireBot, chatView, messageView, sendRich, TgError, requireLimit, countUsage } from "@/lib/telegram";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function loadChat(ownerId: string, botId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new TgError("Chat not found", 404);
  const chat = await TelegramChat.findOne({ _id: id, userId: ownerId, botId });
  if (!chat) throw new TgError("Chat not found", 404);
  return chat;
}

/** One conversation (last 300 messages). Opening it marks it read. */
export const GET = tgRoute(
  async (actor, req: Request, { params }: Ctx) => {
    const bot = await requireBot(actor.ownerId);
    const chat = await loadChat(actor.ownerId, bot.botId, (await params).id);
    const msgs = await TelegramMessage.find({ chat: chat._id }).sort({ createdAt: -1 }).limit(300).lean();
    if (chat.unread && new URL(req.url).searchParams.get("peek") !== "1") {
      chat.unread = 0;
      await chat.save();
    }
    return Response.json({ chat: chatView(chat), messages: msgs.reverse().map(messageView) });
  },
  { pages: ["/telegram"] }
);

/** Reply: { text } */
export const POST = tgRoute(
  async (actor, req: Request, { params }: Ctx) => {
    const bot = await requireBot(actor.ownerId);
    const chat = await loadChat(actor.ownerId, bot.botId, (await params).id);
    const { text: raw } = await req.json().catch(() => ({}));
    const text = String(raw || "").trim();
    if (!text) throw new TgError("Type a message first.");
    if (text.length > 4096) throw new TgError("Telegram messages can be up to 4096 characters.");
    await requireLimit(actor.ownerId, "telegramReplies");
    // Replies understand *bold* _italic_ … and {first_name} too
    const r = await sendRich(bot, chat, { text }, { id: actor.actorId, name: actor.actorName });
    if (!r.ok) return Response.json({ error: r.error, message: messageView(r.msg), blocked: r.blocked }, { status: 400 });
    countUsage(actor.ownerId, "telegramReplies");
    return Response.json({ success: true, message: messageView(r.msg) });
  },
  { pages: ["/telegram"] }
);
