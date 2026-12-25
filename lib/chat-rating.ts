/* eslint-disable @typescript-eslint/no-explicit-any */
/** Asks a customer to rate the chat with 1 to 5 stars, and saves the answer. */
import mongoose from "mongoose";
import ChatRating from "@/models/ChatRating";
import ChatSetting from "@/models/ChatSetting";
import Message from "@/models/Message";
import { digits, phoneForms } from "@/lib/chat-scope";
import { noteUnread } from "@/lib/chat-state";
import { chatOptions } from "@/lib/stop-words";
import { chatWindowEnd } from "@/lib/chat-window";
import { sendChat, sendChatText, type From } from "@/lib/chat-send";
import { checkLimit, incrementUsage } from "@/lib/limits";
import type { NumberOwner } from "@/lib/number-owners";

const NAMES = ["", "Very bad", "Bad", "Okay", "Good", "Very good"];
export const RATE = /^RATE:([a-f\d]{24}):([1-5])$/;

export async function askRating(o: { key: string; from: From; phone: string; name: string; by: { id: string; personId: string; name: string } }) {
  if (!(await chatWindowEnd(o.from.phoneNumberId, o.phone))) throw new Error("The customer has not written in the last 24 hours, so WhatsApp won't allow this message now.");
  const chat = { phoneNumberId: o.from.phoneNumberId, phone: o.phone };
  if (await ChatRating.exists({ ...chat, createdAt: { $gt: new Date(Date.now() - 24 * 3600_000) } })) throw new Error("This customer was already asked in the last 24 hours.");
  const limit = await checkLimit(o.by.id, "chatRatings");
  if (!limit.allowed) throw new Error(limit.message);
  const opt = await chatOptions(o.key);
  const doc: any = await ChatRating.create({ ...chat, key: o.key, name: o.name, askedBy: o.by.personId, askedByName: o.by.name });
  try {
    await sendChat(o.from, o.phone, {
      payload: {
        type: "interactive",
        interactive: {
          type: "list", body: { text: opt.ratingText.slice(0, 1024) },
          action: { button: "Rate us", sections: [{ title: "Your rating", rows: [5, 4, 3, 2, 1].map((n) => ({ id: `RATE:${doc._id}:${n}`, title: "⭐".repeat(n), description: NAMES[n] })) }] },
        },
      },
      text: `${opt.ratingText}\n[Rate us: 1 to 5 stars]`, charge: "Chat Rating Message Charge", source: "chat-rating", interactive: true,
    });
  } catch (e) {
    await ChatRating.deleteOne({ _id: doc._id });
    throw e;
  }
  await incrementUsage(o.by.id, "chatRatings");
}

/** "⭐⭐⭐⭐" = 4. With `typed` also "4", "4/5" and "4 stars". 0 = no stars. */
export function starsOf(text: string, typed = false): number {
  const t = String(text || "").trim().replace(/\uFE0F/g, "");
  if (/^(?:[⭐★🌟]\s*){1,5}$/u.test(t)) return [...t.replace(/\s/g, "")].length;
  const n = typed ? /^([1-5])(?:\s*(?:\/|out of)\s*5)?(?:\s*stars?)?[.!]?$/i.exec(t) : null;
  return n ? Number(n[1]) : 0;
}

const DAY = 24 * 3600_000;

/**
 * True when the message was a rating: a tap on one of our stars, or stars that were typed.
 * The comment after few stars is only saved here (false), so the team still sees it like every message.
 */
export async function handleRatingReply(msg: any, owners: NumberOwner[]): Promise<boolean> {
  const phoneNumberId = owners[0].phoneNumberId, phone = String(msg.from || "").replace(/\D/g, "");
  const chat = { phoneNumberId, phone };
  const hit = RATE.exec(String(msg.interactive?.list_reply?.id || ""));
  let match: any = hit && { _id: new mongoose.Types.ObjectId(hit[1]), ...chat }, stars = hit ? Number(hit[2]) : 0;
  if (!hit) {
    const text = msg.type === "text" ? String(msg.text?.body || "").trim() : "";
    if (!text) return false;
    stars = starsOf(text, true);
    if (stars) {
      const open: any = await ChatRating.findOne({ ...chat, stars: 0, createdAt: { $gt: new Date(Date.now() - 3 * DAY) } }).sort({ createdAt: -1 }).select("_id").lean();
      // A plain "4" is only a rating when our question was the last thing we sent
      if (open && (starsOf(text) || (await lastSource(chat)) === "chat-rating")) match = { _id: open._id, ...chat };
    }
    if (!match) {
      await ChatRating.updateOne({ ...chat, comment: "", commentUntil: { $gt: new Date() } }, { $set: { comment: text.slice(0, 1000), commentUntil: null } });
      return false;
    }
  }
  const before: any = await ChatRating.findOneAndUpdate(match, { $set: { stars, answeredAt: new Date() } }, { returnDocument: "before" }).lean();
  if (!before) return true;
  const opt = await chatOptions(before.key), unhappy = stars <= 2 && opt.ratingReopen;
  // The answer is no new question: a chat that was Done stays Done. Unhappy customers come back to the open and unread chats.
  if (unhappy) await ChatSetting.updateOne(chat, { $set: { doneAt: null } });
  else await ChatSetting.updateOne({ ...chat, doneAt: { $ne: null } }, { $set: { doneAt: new Date() } });
  if (unhappy && before.stars !== stars) await noteUnread(phoneNumberId, phone);
  if (before.stars) return true; // changed their mind: thanked already
  const askWhy = stars <= 3 && opt.ratingLowText.trim();
  const text = askWhy ? opt.ratingLowText : [opt.ratingThanks.trim(), stars >= 4 ? opt.ratingLink : ""].filter(Boolean).join("\n\n");
  if (askWhy) await ChatRating.updateOne({ _id: before._id }, { $set: { commentUntil: new Date(Date.now() + DAY) } });
  const o = owners[0];
  if (text.trim()) await sendChatText({ userId: String(o.userId), phoneNumberId: o.phoneNumberId, token: o.accessToken }, phone, text, "Chat Rating Message Charge", "chat-rating").catch((e) => console.error("[rating] thanks:", e?.message));
  return true;
}

const lastSource = async (c: { phoneNumberId: string; phone: string }) =>
  ((await Message.findOne({ whatsappPhoneNumberId: c.phoneNumberId, phone: { $in: phoneForms(c.phone) }, direction: "out" }).sort({ createdAt: -1 }).select("source").lean()) as any)?.source;

/**
 * Live Chat can have the stars of a customer while the rating is still open: the answer came in while the server was
 * restarting or still had an older version. The chat is the truth, so take the stars from there.
 */
export async function findLostAnswers(match: Record<string, unknown>) {
  const open: any[] = await ChatRating.find({ ...match, stars: 0 }).sort({ createdAt: -1 }).limit(200).select("phoneNumberId phone createdAt").lean();
  if (!open.length) return;
  const said: any[] = await Message.find({
    whatsappPhoneNumberId: { $in: [...new Set(open.map((r) => r.phoneNumberId))] }, phone: { $in: [...new Set(open.flatMap((r) => phoneForms(r.phone)))] },
    direction: "in", createdAt: { $gt: new Date(open.at(-1).createdAt) }, text: /^\s*[⭐★🌟]/u,
  }).sort({ createdAt: 1 }).limit(1000).select("whatsappPhoneNumberId phone text createdAt").lean();
  for (const m of said) {
    const stars = starsOf(m.text), at = +new Date(m.createdAt);
    // `open` is newest first: the newest question before this answer. WhatsApp gives whole seconds.
    const r = stars && open.find((x) => x.phoneNumberId === m.whatsappPhoneNumberId && x.phone === digits(m.phone) && +new Date(x.createdAt) <= at + 1000);
    if (r) await ChatRating.updateOne({ _id: r._id, $or: [{ stars: 0 }, { answeredAt: { $lt: new Date(at) } }] }, { $set: { stars, answeredAt: new Date(at) } });
  }
}
