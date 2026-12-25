/* eslint-disable @typescript-eslint/no-explicit-any */
/** Which chats of a number are Done or blocked. A chat is Done until the customer writes again. */
import ChatSetting from "@/models/ChatSetting";
import Message from "@/models/Message";
import { digits, phoneForms } from "@/lib/chat-scope";

export type ChatFilter = "all" | "open" | "done" | "blocked";
export const cleanFilter = (v: unknown): ChatFilter => (v === "open" || v === "done" || v === "blocked" ? v : "all");

export async function chatStates(phoneNumberId: string): Promise<{ done: Set<string>; blocked: Set<string>; pinned: Set<string> }> {
  const rows: any[] = await ChatSetting.find({ phoneNumberId, $or: [{ doneAt: { $ne: null } }, { blockedAt: { $ne: null } }, { pinnedAt: { $ne: null } }] }).select("phone doneAt blockedAt pinnedAt").lean();
  const blocked = new Set(rows.filter((r) => r.blockedAt).map((r) => String(r.phone)));
  const pinned = new Set(rows.filter((r) => r.pinnedAt).map((r) => String(r.phone)));
  const marked = rows.filter((r) => r.doneAt);
  if (!marked.length) return { done: new Set(), blocked, pinned };
  const oldest = marked.reduce((a, r) => Math.min(a, new Date(r.doneAt).getTime()), Infinity);
  const last: any[] = await Message.aggregate([
    { $match: { whatsappPhoneNumberId: phoneNumberId, direction: "in", createdAt: { $gt: new Date(oldest) }, phone: { $in: marked.flatMap((r) => phoneForms(String(r.phone))) } } },
    { $group: { _id: "$phone", at: { $max: "$createdAt" } } },
  ]);
  const wrote = new Map<string, number>();
  for (const l of last) wrote.set(digits(l._id), Math.max(wrote.get(digits(l._id)) || 0, new Date(l.at).getTime()));
  return { done: new Set(marked.filter((r) => !((wrote.get(String(r.phone)) || 0) > new Date(r.doneAt).getTime())).map((r) => String(r.phone))), blocked, pinned };
}

export const fits = (filter: ChatFilter, phone: string, s: { done: Set<string>; blocked: Set<string> }) => {
  const p = digits(phone);
  if (filter === "blocked") return s.blocked.has(p);
  if (filter === "done") return s.done.has(p) && !s.blocked.has(p);
  if (filter === "open") return !s.done.has(p) && !s.blocked.has(p);
  return true;
};
