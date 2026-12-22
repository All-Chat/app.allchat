/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Telegram broadcasts: check what's being sent, and the sending run itself
 * (drafts → sending → done; Stop pauses it, Run again resumes for the people not
 * reached yet; scheduled ones are started by the background loop in instrumentation.ts).
 */
import { promises as fs } from "fs";
import { handOver } from "@/lib/work/hand-over";
import { TelegramBot, TelegramBroadcast, TelegramChat, TelegramMessage } from "@/models/Telegram";
import { TgError, sendRich, tg, botToken, buttonsMarkup, fillVars, toTelegramHtml, type RichMedia, type TgButton } from "@/lib/telegram";
import { isTgMediaName, readTgMedia, removeTgMedia, tgMediaPath } from "@/lib/telegram-media";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type BroadcastInput = {
  text: string;
  media: { kind: RichMedia["kind"]; name: string; fileName: string; size: number } | null;
  buttons: TgButton[];
};

/** Check and clean the message, file and buttons sent from the page. `existing` = the saved file of a draft being edited. */
export async function parseBroadcastInput(body: any, existing?: any): Promise<BroadcastInput & { keepMedia?: boolean }> {
  const text = String(body?.text || "").trim();
  let media: BroadcastInput["media"] = null;
  let keepMedia = false;
  const m = body?.media;
  // Unchanged file of a draft (also a copied draft that only has Telegram's copy)
  if (m && existing?.kind && m.kind === existing.kind && (m.name || "") === (existing.name || "")) {
    keepMedia = true;
    media = { kind: existing.kind, name: existing.name || "", fileName: existing.fileName, size: existing.size };
  } else if (m?.name) {
    if (!isTgMediaName(String(m.name)) || !["photo", "video", "animation", "document"].includes(m.kind)) throw new TgError("The attached file is not valid. Attach it again.");
    const stat = await fs.stat(tgMediaPath(m.name)).catch(() => null);
    if (!stat) throw new TgError("The attached file expired. Attach it again.");
    media = { kind: m.kind, name: m.name, fileName: String(m.fileName || "file").slice(0, 120), size: stat.size };
  }
  const buttons: TgButton[] = (Array.isArray(body?.buttons) ? body.buttons : [])
    .slice(0, 8)
    .map((b: any) => ({ type: b?.type === "reply" ? "reply" : "url", label: String(b?.label || "").trim().slice(0, 64), url: String(b?.url || "").trim().slice(0, 500) }))
    .filter((b: TgButton) => b.label);
  for (const b of buttons) {
    if (b.type === "url") {
      if (!/^https?:\/\/\S+\.\S+/.test(b.url || "") && !/^tg:\/\//.test(b.url || "")) throw new TgError(`Button “${b.label}” needs a full link starting with https://`);
    } else delete b.url;
  }
  if (!text && !media) throw new TgError("Type a message or attach a file.");
  if (media && text.length > 1024) throw new TgError("With a photo, video or file the text can be up to 1024 characters.");
  if (text.length > 4096) throw new TgError("Telegram messages can be up to 4096 characters.");
  return { text, media, buttons, keepMedia };
}

/** Parse a schedule time; must be at least a minute ahead and at most 6 months. */
export function parseWhen(raw: unknown) {
  const at = new Date(String(raw || ""));
  if (isNaN(at.getTime())) throw new TgError("Pick a date and time to schedule.");
  if (at.getTime() < Date.now() + 60 * 1000) throw new TgError("Schedule at least a minute from now.");
  if (at.getTime() > Date.now() + 180 * 86400 * 1000) throw new TgError("You can schedule up to 6 months ahead.");
  return at;
}

export function broadcastView(b: any) {
  return {
    id: String(b._id),
    text: b.text || "",
    media: b.media?.kind ? { kind: b.media.kind, name: b.media.name, fileName: b.media.fileName, size: b.media.size } : null,
    buttons: (b.buttons || []).map((x: any) => ({ type: x.type, label: x.label, url: x.url || "" })),
    clicks: b.clicks || [],
    status: b.status,
    scheduledAt: b.scheduledAt,
    total: b.total || 0,
    sent: b.sent || 0,
    failed: b.failed || 0,
    blocked: b.blocked || 0,
    error: b.error || "",
    stopRequested: !!b.stopRequested,
    edit: b.edit?.status ? { status: b.edit.status, done: b.edit.done || 0, failed: b.edit.failed || 0, total: b.edit.total || 0, at: b.edit.at } : null,
    createdByName: b.createdByName || "",
    createdAt: b.createdAt,
    startedAt: b.startedAt,
    finishedAt: b.finishedAt,
  };
}

/**
 * Send a broadcast (or the rest of a stopped one). Claims it first, so it can never run twice.
 * Runs in the background; checks for Stop every few messages.
 */
export async function runBroadcast(id: string) {
  const b: any = await TelegramBroadcast.findOneAndUpdate(
    { _id: id, status: { $in: ["draft", "scheduled", "stopped"] } },
    { $set: { status: "sending", stopRequested: false, error: "" } },
    { new: true }
  );
  if (!b) return;
  if (!b.startedAt) await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { startedAt: new Date() } });

  let sent = b.sent || 0;
  let failed = b.failed || 0;
  let blocked = b.blocked || 0;
  const save = (extra: Record<string, unknown> = {}) => TelegramBroadcast.updateOne({ _id: b._id }, { $set: { sent, failed, blocked, ...extra } });

  try {
    const bot: any = await TelegramBot.findOne({ userId: b.userId, botId: b.botId });
    if (!bot) {
      await save({ status: "failed", error: "The Telegram bot is no longer connected.", finishedAt: new Date() });
      return;
    }
    // Everyone not reached yet (so Run again after Stop continues where it left off)
    const done = await TelegramMessage.distinct("chat", { broadcastId: b._id, direction: "out" });
    const chats = await TelegramChat.find({ userId: b.userId, botId: b.botId, type: "private", blocked: false, _id: { $nin: done } })
      .select("_id chatId firstName lastName username")
      .lean();
    await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { total: done.length + chats.length } });
    if (!chats.length && !done.length) {
      await save({ status: "failed", error: "Nobody has started your bot yet.", finishedAt: new Date() });
      return;
    }

    const live: RichMedia | null = b.media?.kind ? { kind: b.media.kind, name: b.media.name, fileName: b.media.fileName, fileId: b.media.fileId || undefined } : null;
    const buttons: TgButton[] = (b.buttons || []).map((x: any) => ({ type: x.type, label: x.label, url: x.url }));

    for (let i = 0; i < chats.length; i++) {
      if (i % 10 === 0 && i > 0) {
        const now: any = await TelegramBroadcast.findById(b._id).select("stopRequested").lean();
        if (now?.stopRequested) {
          await save({ status: "stopped", stopRequested: false });
          return;
        }
      }
      const chat = chats[i];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await sendRich(bot, chat, { text: b.text, media: live, readFile: readTgMedia, buttons }, { id: b.createdBy, name: b.createdByName, broadcastId: b._id });
          if (r.ok && live && !live.fileId && r.fileId) {
            live.fileId = r.fileId;
            await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { "media.fileId": r.fileId } });
          }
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
      if (i % 20 === 19) await save();
      await sleep(50);
    }
    await save({ status: "done", finishedAt: new Date() });
    if (b.media?.name) await removeTgMedia(b.media.name);
  } catch (err: any) {
    console.error("[Telegram broadcast]", err?.message || err);
    await save({ status: "failed", error: err?.message || "Sending stopped by an error", finishedAt: new Date() }).catch(() => {});
  }
}

/** Background loop: start scheduled broadcasts that are due; release ones stuck by a server restart. */
export async function runDueBroadcasts() {
  // "sending" with no progress for 15 minutes = the server restarted mid-way: mark stopped so it can be resumed
  await TelegramBroadcast.updateMany(
    { status: "sending", updatedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } },
    { $set: { status: "stopped", error: "Paused because the server restarted. Press Resume to send to the rest." } }
  );
  await TelegramBroadcast.updateMany(
    { "edit.status": "editing", updatedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } },
    { $set: { "edit.status": "done" } }
  );
  const due = await TelegramBroadcast.find({ status: "scheduled", scheduledAt: { $lte: new Date() } }).select("_id").limit(5).lean();
  // One job each, so several Telegram workers send them side by side
  for (const d of due) await handOver("telegram", "broadcast", { id: String(d._id) }, `tg:${d._id}`);
  return due.length;
}

/**
 * "Edit for everyone": change the text and buttons of a broadcast that was already sent.
 * Telegram edits the message in every chat that got it (the file itself stays the same).
 */
export async function editSentBroadcast(id: string, input: { text: string; buttons: TgButton[] }) {
  const b: any = await TelegramBroadcast.findOneAndUpdate(
    { _id: id, status: { $in: ["done", "stopped", "failed"] }, "edit.status": { $ne: "editing" } },
    { $set: { "edit.status": "editing", "edit.done": 0, "edit.failed": 0, "edit.at": new Date() } },
    { new: true }
  );
  if (!b) return;
  let done = 0;
  let failed = 0;
  try {
    const bot: any = await TelegramBot.findOne({ userId: b.userId, botId: b.botId });
    if (!bot) throw new Error("The Telegram bot is no longer connected.");
    const token = botToken(bot);
    const hasMedia = !!b.media?.kind;

    // Keep tap counts for buttons that stayed the same
    const oldButtons: TgButton[] = b.buttons || [];
    const clicks = input.buttons.map((nb) => {
      const k = oldButtons.findIndex((ob) => ob.type === nb.type && ob.label === nb.label);
      return k >= 0 ? b.clicks?.[k] || 0 : 0;
    });
    await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { text: input.text, buttons: input.buttons, clicks } });

    const outs: any[] = await TelegramMessage.find({ broadcastId: b._id, direction: "out", status: "sent", tgMessageId: { $ne: null } }).select("_id chat tgMessageId").lean();
    await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { "edit.total": outs.length } });
    const chats = new Map(
      (await TelegramChat.find({ _id: { $in: outs.map((o) => o.chat) } }).select("chatId firstName lastName username").lean()).map((c: any) => [String(c._id), c])
    );
    const reply_markup = buttonsMarkup(input.buttons, b._id) || { inline_keyboard: [] };

    for (let i = 0; i < outs.length; i++) {
      const o = outs[i];
      const chat: any = chats.get(String(o.chat));
      if (!chat) {
        failed++;
        continue;
      }
      const personal = fillVars(input.text, chat);
      const call = (parse: boolean) =>
        hasMedia
          ? tg(token, "editMessageCaption", { chat_id: chat.chatId, message_id: o.tgMessageId, caption: parse ? toTelegramHtml(personal) : personal, parse_mode: parse ? "HTML" : undefined, reply_markup })
          : tg(token, "editMessageText", { chat_id: chat.chatId, message_id: o.tgMessageId, text: parse ? toTelegramHtml(personal) : personal, parse_mode: parse ? "HTML" : undefined, reply_markup });
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          try {
            await call(true);
          } catch (e: any) {
            if (e instanceof TgError && /parse entities|can't find end/i.test(e.message)) await call(false);
            else throw e;
          }
          await TelegramMessage.updateOne({ _id: o._id }, { $set: { text: personal } });
          done++;
          break;
        } catch (e: any) {
          if (e instanceof TgError && e.code === 429 && attempt < 2) {
            await sleep(((e.retryAfter || 3) + 1) * 1000);
            continue;
          }
          // Same text as before counts as done
          if (e instanceof TgError && /not modified/i.test(e.message)) done++;
          else failed++;
          break;
        }
      }
      if (i % 20 === 19) await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { "edit.done": done, "edit.failed": failed } });
      await sleep(40);
    }
    await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { "edit.status": "done", "edit.done": done, "edit.failed": failed, "edit.at": new Date() } });
  } catch (err: any) {
    console.error("[Telegram broadcast edit]", err?.message || err);
    await TelegramBroadcast.updateOne({ _id: b._id }, { $set: { "edit.status": "done", "edit.done": done, "edit.failed": failed, error: err?.message || "Editing stopped by an error" } }).catch(() => {});
  }
}
