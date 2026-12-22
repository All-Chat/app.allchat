/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { after } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { TelegramBot, TelegramBroadcast, TelegramChat, TelegramMessage } from "@/models/Telegram";
import { safeEqual, parseIncoming, preview, sendText, tg, botToken } from "@/lib/telegram";
import { runTelegramWorkflows } from "@/lib/telegram-flow";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const OK = () => new Response("ok");

/**
 * Public: Telegram calls this for every new message to the customer's bot.
 * Checked with the secret token we gave Telegram in setWebhook.
 * Always answers 200 (otherwise Telegram keeps retrying the same update).
 */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return new Response("not found", { status: 404 });
  await connectDB();
  const bot: any = await TelegramBot.findById(id);
  if (!bot) return new Response("not found", { status: 404 });
  if (!safeEqual(req.headers.get("x-telegram-bot-api-secret-token") || "", bot.webhookSecret)) return new Response("forbidden", { status: 403 });

  const update: any = await req.json().catch(() => null);
  if (!update) return OK();

  try {
    // Someone stopped / blocked the bot, or started it again
    if (update.my_chat_member) {
      const m = update.my_chat_member;
      const status = m.new_chat_member?.status;
      if (m.chat?.id) {
        await TelegramChat.updateOne(
          { userId: bot.userId, botId: bot.botId, chatId: String(m.chat.id) },
          { $set: { blocked: status === "kicked" || status === "left" } }
        );
      }
      return OK();
    }

    // Tap on a workflow button
    if (update.callback_query) {
      const q = update.callback_query;
      await tg(botToken(bot), "answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
      const chatId = q.message?.chat?.id;
      if (!chatId) return OK();
      const chat: any = await TelegramChat.findOne({ userId: bot.userId, botId: bot.botId, chatId: String(chatId) });
      if (!chat) return OK();
      const label =
        (q.message?.reply_markup?.inline_keyboard || []).flat().find((b: any) => b.callback_data === q.data)?.text || "Button";
      // Reply button on a broadcast: "bc:<broadcastId>:<index>" — count the tap for the report
      let broadcastId: string | null = null;
      const bc = String(q.data || "").match(/^bc:([a-f0-9]{24}):(\d{1,2})$/);
      if (bc) {
        broadcastId = bc[1];
        await TelegramBroadcast.updateOne({ _id: bc[1], userId: bot.userId }, { $inc: { [`clicks.${bc[2]}`]: 1 } }).catch(() => {});
      }
      await TelegramMessage.create({ userId: bot.userId, chat: chat._id, direction: "in", kind: "text", text: `🔘 ${label}`, status: "received", broadcastId });
      await TelegramChat.updateOne({ _id: chat._id }, { $set: { lastMessageAt: new Date(), lastText: `🔘 ${label}`, lastDirection: "in" }, $inc: { unread: 1 } });
      // Run after answering Telegram, so delays in the flow don't make Telegram re-send the tap
      after(() => runTelegramWorkflows(bot, chat, { callback: String(q.data || "") }).then(() => undefined).catch((e) => console.error("[Telegram workflow]", e?.message || e)));
      return OK();
    }

    const m = update.message || update.edited_message;
    if (!m?.chat?.id || m.from?.is_bot) return OK();

    const from = m.from || {};
    const chatInfo = m.chat;
    const parsed: any = parseIncoming(m);
    const text = update.edited_message ? `✏️ ${parsed.text}` : parsed.text;
    const isStart = parsed.kind === "text" && /^\/start\b/.test(parsed.text);

    const chat: any = await TelegramChat.findOneAndUpdate(
      { userId: bot.userId, botId: bot.botId, chatId: String(chatInfo.id) },
      {
        $set: {
          type: chatInfo.type || "private",
          title: chatInfo.title || "",
          firstName: (chatInfo.type === "private" ? chatInfo.first_name : from.first_name) || "",
          lastName: (chatInfo.type === "private" ? chatInfo.last_name : from.last_name) || "",
          username: (chatInfo.type === "private" ? chatInfo.username : chatInfo.username) || "",
          languageCode: from.language_code || "",
          lastMessageAt: new Date(),
          lastText: isStart ? "Started the bot" : preview(parsed.kind, text),
          lastDirection: "in",
          blocked: false,
        },
        $inc: { unread: 1 },
        $setOnInsert: { startedAt: new Date() },
      },
      { upsert: true, new: true }
    );

    await TelegramMessage.create({
      userId: bot.userId,
      chat: chat._id,
      direction: "in",
      kind: parsed.kind,
      text: isStart ? "▶️ Started the bot" : text,
      fileId: parsed.fileId || "",
      fileName: parsed.fileName || "",
      mimeType: parsed.mimeType || "",
      tgMessageId: m.message_id ?? null,
      status: "received",
      sentByName: chatInfo.type === "private" ? "" : [from.first_name, from.last_name].filter(Boolean).join(" "),
    });

    // Workflows linked to this bot (Automation → Workflows), then the auto welcome on Start.
    // Runs after answering Telegram, so a slow flow never makes Telegram send the message twice.
    const wantsFlow = !update.edited_message && parsed.kind === "text";
    if (wantsFlow || (isStart && bot.welcomeMessage)) {
      after(async () => {
        let handled = false;
        if (wantsFlow) {
          handled = await runTelegramWorkflows(bot, chat, { text: parsed.text }).catch((e) => {
            console.error("[Telegram workflow]", e?.message || e);
            return false;
          });
        }
        if (isStart && bot.welcomeMessage && !handled) await sendText(bot, chat, bot.welcomeMessage, { name: "Auto welcome" }).catch(() => {});
      });
    }
  } catch (err: any) {
    console.error("[Telegram webhook]", err?.message || err);
  }
  return OK();
}
