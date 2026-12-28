/* eslint-disable @typescript-eslint/no-explicit-any */
/** Which chats of a number are Done or blocked. A chat is Done until the customer writes again. */
import ChatSetting from "@/models/ChatSetting";
import Message from "@/models/Message";
import { digits, phoneForms } from "@/lib/chat-scope";

export type ChatFilter = "all" | "unread" | "open" | "done" | "blocked" | "later";
export const cleanFilter = (v: unknown): ChatFilter => (v === "unread" || v === "open" || v === "done" || v === "blocked" || v === "later" ? v : "all");

export type ChatStates = { done: Set<string>; blocked: Set<string>; pinned: Set<string>; unread: Map<string, number>; later: Map<string, Date> };
export const noStates = (): ChatStates => ({ done: new Set(), blocked: new Set(), pinned: new Set(), unread: new Map(), later: new Map() });

/** One more message nobody has read. Counted when it arrives, so the chat list never has to count messages. */
export async function noteUnread(phoneNumberId: string, phone: unknown) {
  const p = digits(phone);
  if (p) await ChatSetting.updateOne({ phoneNumberId, phone: p }, { $inc: { unread: 1 }, $set: { lastInAt: new Date() } }, { upsert: true }).catch((e: any) => console.error("[unread]", e?.message));
}

/** `lastIn`: when each person (digits) last wrote, when the caller already knows it. */
export async function chatStates(phoneNumberId: string, lastIn?: Map<string, number>): Promise<ChatStates> {
  const rows: any[] = await ChatSetting.find({ phoneNumberId, $or: [{ doneAt: { $ne: null } }, { blockedAt: { $ne: null } }, { pinnedAt: { $ne: null } }, { snoozeUntil: { $ne: null } }, { unread: { $gt: 0 } }] }).select("phone doneAt blockedAt pinnedAt unread snoozeUntil").lean();
  const blocked = new Set(rows.filter((r) => r.blockedAt).map((r) => String(r.phone)));
  const pinned = new Set(rows.filter((r) => r.pinnedAt).map((r) => String(r.phone)));
  const unread = new Map<string, number>(rows.filter((r) => r.unread > 0).map((r) => [String(r.phone), Number(r.unread)]));
  const later = new Map<string, Date>(rows.filter((r) => r.snoozeUntil && +new Date(r.snoozeUntil) > Date.now()).map((r) => [String(r.phone), new Date(r.snoozeUntil)]));
  const marked = rows.filter((r) => r.doneAt);
  if (!marked.length) return { done: new Set(), blocked, pinned, unread, later };
  const oldest = marked.reduce((a, r) => Math.min(a, new Date(r.doneAt).getTime()), Infinity);
  const last: any[] = lastIn ? [] : await Message.aggregate([
    { $match: { whatsappPhoneNumberId: phoneNumberId, direction: "in", createdAt: { $gt: new Date(oldest) }, phone: { $in: marked.flatMap((r) => phoneForms(String(r.phone))) } } },
    { $group: { _id: "$phone", at: { $max: "$createdAt" } } },
  ]);
  const wrote = new Map<string, number>(lastIn);
  for (const l of last) wrote.set(digits(l._id), Math.max(wrote.get(digits(l._id)) || 0, new Date(l.at).getTime()));
  return { done: new Set(marked.filter((r) => !((wrote.get(String(r.phone)) || 0) > new Date(r.doneAt).getTime())).map((r) => String(r.phone))), blocked, pinned, unread, later };
}

export const fits = (filter: ChatFilter, phone: string, s: Pick<ChatStates, "done" | "blocked" | "unread"> & { later?: Map<string, Date> }) => {
  const p = digits(phone);
  if (filter === "later") return !!s.later?.has(p) && !s.blocked.has(p);
  if (filter === "unread") return s.unread.has(p) && !s.blocked.has(p) && !s.later?.has(p);
  if (filter === "blocked") return s.blocked.has(p);
  if (filter === "done") return s.done.has(p) && !s.blocked.has(p);
  if (filter === "open") return !s.done.has(p) && !s.blocked.has(p) && !s.later?.has(p);
  return true;
};
