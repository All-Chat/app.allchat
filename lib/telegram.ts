/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Telegram channel — server helpers.
 * Talks to the Telegram Bot API (https://core.telegram.org/bots/api) with the
 * customer's own bot token (made with @BotFather).
 */
import crypto from "crypto";
import { getMetaActor, type MetaActor } from "@/lib/meta-social";
import { encryptSecret, decryptSecret } from "@/lib/totp";
import { checkLimit, incrementUsage, type LimitResource } from "@/lib/limits";
import { TelegramBot, TelegramChat, TelegramMessage } from "@/models/Telegram";

export class TgError extends Error {
  status: number;
  code?: number;
  retryAfter?: number;
  constructor(message: string, status = 400, code?: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export const TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,50}$/;

/** Call a Bot API method. Throws TgError with Telegram's own description. */
export async function tg<T = any>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
      cache: "no-store",
    });
  } catch {
    throw new TgError("Couldn't reach Telegram. Please try again.", 502);
  }
  return tgResult<T>(res);
}

/** Same as tg(), but uploads a file (multipart) in `fileField`. */
export async function tgUpload<T = any>(token: string, method: string, fields: Record<string, unknown>, fileField: string, bytes: Buffer, fileName: string): Promise<T> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) fd.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  fd.append(fileField, new Blob([new Uint8Array(bytes)]), fileName);
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", body: fd, cache: "no-store" });
  } catch {
    throw new TgError("Couldn't reach Telegram. Please try again.", 502);
  }
  return tgResult<T>(res);
}

async function tgResult<T>(res: Response): Promise<T> {
  const data: any = await res.json().catch(() => ({}));
  if (!data?.ok) {
    const code = data?.error_code || res.status;
    let msg = String(data?.description || `Telegram request failed (${res.status})`).replace(/^(Bad Request|Forbidden|Unauthorized|Conflict): /, "");
    if (code === 401 || code === 404) msg = "Telegram says this bot token is not valid. Copy it again from @BotFather.";
    throw new TgError(msg, code === 429 ? 429 : code === 401 || code === 404 ? 400 : code === 403 ? 403 : 400, code, data?.parameters?.retry_after);
  }
  return data.result as T;
}

export const encryptToken = (t: string) => encryptSecret(t);
export const botToken = (bot: any) => decryptSecret(bot.tokenEnc);
export const newSecret = () => crypto.randomBytes(24).toString("hex");

/**
 * Public https address of the dashboard (Telegram must reach it directly).
 * NEXTAUTH_URL comes first: APP_URL can be the marketing site (e.g. allchat.in), which
 * redirects to the app — and Telegram treats any redirect (307) as a failed delivery.
 */
export function publicBase() {
  return (process.env.TELEGRAM_PUBLIC_URL || process.env.NEXTAUTH_URL || process.env.META_PUBLIC_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
}

export const TG_UPDATES = ["message", "edited_message", "my_chat_member", "callback_query"];

/** Point the bot's webhook at this AllChat install (again). */
export async function syncWebhook(bot: any) {
  await tg(botToken(bot), "setWebhook", { url: webhookUrl(String(bot._id)), secret_token: bot.webhookSecret, allowed_updates: TG_UPDATES, max_connections: 40 });
}
export const webhookUrl = (botDocId: string) => `${publicBase()}/api/telegram/webhook/${botDocId}`;

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a || "");
  const y = Buffer.from(b || "");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ------------------------------ Access ------------------------------ */

export const TG_PAGES = ["/telegram", "/telegram/broadcasts", "/telegram/settings"] as const;

export function tgPageAllowed(actor: Pick<MetaActor, "blocked">, href: string) {
  return !actor.blocked.includes(href) && !actor.blocked.includes("category:Telegram");
}

type Access = { pages?: string[]; ownerOnly?: boolean };

/** Wrap a route: 401 signed out, 403 without access, TgError -> JSON. Team members use their owner's bot. */
export function tgRoute<A extends any[]>(fn: (actor: MetaActor, ...args: A) => Promise<Response>, access: Access = {}) {
  return async (...args: A): Promise<Response> => {
    try {
      const actor = await getMetaActor();
      if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });
      if (access.ownerOnly && !actor.isOwner) return Response.json({ error: "Only the account owner can change the Telegram connection." }, { status: 403 });
      if (access.pages?.length && !access.pages.some((p) => tgPageAllowed(actor, p)))
        return Response.json({ error: "You don't have access to this page. Ask your admin or account owner." }, { status: 403 });
      return await fn(actor, ...args);
    } catch (err: any) {
      if (err instanceof TgError) return Response.json({ error: err.message }, { status: err.status });
      console.error("[Telegram]", err?.message || err);
      return Response.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}

export async function requireBot(ownerId: string) {
  const bot = await TelegramBot.findOne({ userId: ownerId });
  if (!bot) throw new TgError("Connect your Telegram bot first (Telegram → Bot Settings).", 409);
  return bot;
}

export async function requireLimit(ownerId: string, resource: LimitResource) {
  const r = await checkLimit(ownerId, resource);
  if (!r.allowed) throw new TgError(r.message || "Plan limit reached. Contact your admin to increase it.", 429);
}
export const countUsage = (ownerId: string, resource: LimitResource) => incrementUsage(ownerId, resource).catch(() => {});

/* ------------------------------ Messages ------------------------------ */

export const chatName = (c: any) =>
  c.title || [c.firstName, c.lastName].filter(Boolean).join(" ") || (c.username ? `@${c.username}` : `Chat ${c.chatId}`);

/** Short preview for the chat list. */
export function preview(kind: string, text: string) {
  const label: Record<string, string> = {
    photo: "📷 Photo",
    video: "🎬 Video",
    document: "📎 File",
    voice: "🎤 Voice message",
    audio: "🎵 Audio",
    sticker: "Sticker",
    location: "📍 Location",
    contact: "👤 Contact",
    other: "Message",
  };
  if (kind === "text") return text.slice(0, 120);
  return text ? `${label[kind] || "Message"} · ${text.slice(0, 100)}` : label[kind] || "Message";
}

/** Turn an incoming Telegram message into what we store. */
export function parseIncoming(m: any) {
  if (m.text) return { kind: "text", text: m.text };
  const caption = m.caption || "";
  if (m.photo?.length) return { kind: "photo", text: caption, fileId: m.photo[m.photo.length - 1].file_id, mimeType: "image/jpeg" };
  if (m.video) return { kind: "video", text: caption, fileId: m.video.file_id, mimeType: m.video.mime_type || "video/mp4", fileName: m.video.file_name || "" };
  if (m.document) return { kind: "document", text: caption, fileId: m.document.file_id, fileName: m.document.file_name || "file", mimeType: m.document.mime_type || "" };
  if (m.voice) return { kind: "voice", text: "", fileId: m.voice.file_id, mimeType: m.voice.mime_type || "audio/ogg" };
  if (m.audio) return { kind: "audio", text: caption, fileId: m.audio.file_id, fileName: m.audio.file_name || m.audio.title || "", mimeType: m.audio.mime_type || "audio/mpeg" };
  if (m.sticker) return { kind: "sticker", text: m.sticker.emoji || "", fileId: m.sticker.is_animated || m.sticker.is_video ? "" : m.sticker.file_id, mimeType: "image/webp" };
  if (m.location) return { kind: "location", text: `https://maps.google.com/?q=${m.location.latitude},${m.location.longitude}` };
  if (m.contact) return { kind: "contact", text: [m.contact.first_name, m.contact.last_name].filter(Boolean).join(" ") + (m.contact.phone_number ? ` · ${m.contact.phone_number}` : "") };
  return { kind: "other", text: caption };
}

/**
 * Send a text to one chat and record it. Marks the chat blocked when the person has
 * stopped the bot (Telegram answers 403). Returns the saved message.
 */
export async function sendText(bot: any, chat: any, text: string, by: { id?: string | null; name?: string; broadcastId?: any } = {}) {
  const base = { userId: bot.userId, chat: chat._id, direction: "out", kind: "text", text, sentBy: by.id || null, sentByName: by.name || "", broadcastId: by.broadcastId || null };
  try {
    const r: any = await tg(botToken(bot), "sendMessage", { chat_id: chat.chatId, text });
    const msg = await TelegramMessage.create({ ...base, status: "sent", tgMessageId: r?.message_id ?? null });
    await TelegramChat.updateOne({ _id: chat._id }, { $set: { lastMessageAt: new Date(), lastText: preview("text", text), lastDirection: "out", blocked: false } });
    return { msg, ok: true as const };
  } catch (e: any) {
    if (e instanceof TgError && e.code === 429) throw e; // caller decides to wait and retry
    const blocked = e instanceof TgError && e.code === 403;
    const error = blocked ? "This person stopped or blocked your bot, so Telegram won't deliver messages." : e?.message || "Sending failed";
    const msg = await TelegramMessage.create({ ...base, status: "failed", error });
    if (blocked) await TelegramChat.updateOne({ _id: chat._id }, { $set: { blocked: true } });
    return { msg, ok: false as const, blocked, error };
  }
}

/* ------------------------------ Formatting & variables ------------------------------ */

export { TG_VARIABLES, fillVars, toTelegramHtml } from "@/lib/telegram-format";
import { fillVars, toTelegramHtml } from "@/lib/telegram-format";

export type TgButton = { type: "url" | "reply"; label: string; url?: string };

/** Buttons under a message. Reply buttons carry "bc:<broadcastId>:<index>" so taps can be counted. */
export function buttonsMarkup(buttons: TgButton[] | undefined, broadcastId?: unknown) {
  const rows = (buttons || [])
    .map((b, i) =>
      b.type === "url" && b.url
        ? [{ text: b.label.slice(0, 64), url: b.url }]
        : b.type === "reply" && broadcastId
          ? [{ text: b.label.slice(0, 64), callback_data: `bc:${String(broadcastId)}:${i}` }]
          : null
    )
    .filter(Boolean);
  return rows.length ? { inline_keyboard: rows } : undefined;
}

export type RichMedia = { kind: "photo" | "video" | "animation" | "document"; name: string; fileName: string; fileId?: string };

const MEDIA_SEND: Record<RichMedia["kind"], { method: string; field: string; store: string }> = {
  photo: { method: "sendPhoto", field: "photo", store: "photo" },
  video: { method: "sendVideo", field: "video", store: "video" },
  animation: { method: "sendAnimation", field: "animation", store: "video" },
  document: { method: "sendDocument", field: "document", store: "document" },
};

function fileIdOf(r: any, kind: RichMedia["kind"]) {
  if (kind === "photo") return r?.photo?.[r.photo.length - 1]?.file_id || "";
  if (kind === "animation") return r?.animation?.file_id || r?.document?.file_id || "";
  return r?.[kind]?.file_id || "";
}

/**
 * Send a formatted message (text, or a photo / video / GIF / file with caption) to one chat,
 * with variables filled in. The first send of a file uploads it; pass the returned fileId
 * for every next person so it isn't uploaded again.
 */
export async function sendRich(
  bot: any,
  chat: any,
  input: { text: string; media?: RichMedia | null; readFile?: (name: string) => Promise<Buffer>; buttons?: TgButton[] },
  by: { id?: string | null; name?: string; broadcastId?: any } = {}
) {
  const personal = fillVars(input.text || "", chat);
  const html = toTelegramHtml(personal);
  const token = botToken(bot);
  const m = input.media || null;
  const spec = m ? MEDIA_SEND[m.kind] : null;
  const base = {
    userId: bot.userId,
    chat: chat._id,
    direction: "out",
    kind: spec ? spec.store : "text",
    text: personal,
    fileName: m?.fileName || "",
    sentBy: by.id || null,
    sentByName: by.name || "",
    broadcastId: by.broadcastId || null,
  };

  const reply_markup = buttonsMarkup(input.buttons, by.broadcastId);
  const send = async (parse: boolean) => {
    if (!m || !spec) return tg(token, "sendMessage", { chat_id: chat.chatId, text: parse ? html : personal, parse_mode: parse ? "HTML" : undefined, reply_markup });
    const fields = { chat_id: chat.chatId, caption: (parse ? html : personal) || undefined, parse_mode: parse && personal ? "HTML" : undefined, reply_markup };
    if (m.fileId) return tg(token, spec.method, { ...fields, [spec.field]: m.fileId });
    if (!input.readFile) throw new TgError("The file is missing. Attach it again.");
    return tgUpload(token, spec.method, fields, spec.field, await input.readFile(m.name), m.fileName);
  };

  try {
    let r: any;
    try {
      r = await send(true);
    } catch (e: any) {
      // Formatting Telegram can't read (e.g. a stray < or unclosed tag): send it as plain text instead
      if (e instanceof TgError && /parse entities|can't find end/i.test(e.message)) r = await send(false);
      else throw e;
    }
    const fileId = m ? fileIdOf(r, m.kind) : "";
    const msg = await TelegramMessage.create({ ...base, status: "sent", fileId, tgMessageId: r?.message_id ?? null });
    await TelegramChat.updateOne({ _id: chat._id }, { $set: { lastMessageAt: new Date(), lastText: preview(base.kind, personal), lastDirection: "out", blocked: false } });
    return { msg, ok: true as const, fileId };
  } catch (e: any) {
    if (e instanceof TgError && e.code === 429) throw e;
    const blocked = e instanceof TgError && e.code === 403;
    const error = blocked ? "This person stopped or blocked your bot, so Telegram won't deliver messages." : e?.message || "Sending failed";
    const msg = await TelegramMessage.create({ ...base, status: "failed", error });
    if (blocked) await TelegramChat.updateOne({ _id: chat._id }, { $set: { blocked: true } });
    return { msg, ok: false as const, blocked, error, fileId: "" };
  }
}

export function chatView(c: any) {
  return {
    id: String(c._id),
    chatId: c.chatId,
    type: c.type,
    name: chatName(c),
    username: c.username || "",
    lastMessageAt: c.lastMessageAt,
    lastText: c.lastText || "",
    lastDirection: c.lastDirection,
    unread: c.unread || 0,
    blocked: !!c.blocked,
    startedAt: c.startedAt,
  };
}

export function messageView(m: any) {
  return {
    id: String(m._id),
    direction: m.direction,
    kind: m.kind,
    text: m.text || "",
    hasFile: !!m.fileId,
    fileName: m.fileName || "",
    mimeType: m.mimeType || "",
    status: m.status,
    error: m.error || "",
    sentByName: m.sentByName || "",
    broadcast: !!m.broadcastId,
    createdAt: m.createdAt,
  };
}
