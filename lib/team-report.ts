/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Team report: who answered how many WhatsApp chats in Live Chat, and how fast.
 * Only replies typed or sent by a person count (Message.sentBy). Campaigns, workflows and the AI Agent don't count, and
 * they don't stop the clock either: the customer still waits for a person.
 */
import Message from "@/models/Message";
import { digits, phoneForms } from "@/lib/chat-scope";

const DAY = 24 * 3600_000;
/** How far back a waiting customer message is looked for */
const LOOK_BACK = 7 * DAY;
const MOST_REPLIES = 100_000;

export type MemberStats = { id: string; chats: number; replies: number; answered: number; usualMs: number | null; within5: number | null };
type Row = { phone: string; whatsappPhoneNumberId?: string | null; createdAt: Date; sentBy?: string | null };

export const median = (list: number[]) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Pure counting. `replies` may start before `from`: those only show which messages were already answered. */
export function countReplies(incoming: Row[], replies: Row[], from: Date): MemberStats[] {
  type Event = { at: number; by: string | null };
  const chats = new Map<string, Event[]>();
  const add = (r: Row, by: string | null) => {
    const key = `${r.whatsappPhoneNumberId || ""}:${digits(r.phone)}`;
    const list = chats.get(key) || [];
    list.push({ at: new Date(r.createdAt).getTime(), by });
    chats.set(key, list);
  };
  for (const r of replies) add(r, String(r.sentBy));
  for (const r of incoming) add(r, null);

  const people = new Map<string, { chats: Set<string>; replies: number; waits: number[] }>();
  for (const [key, events] of chats) {
    events.sort((a, b) => a.at - b.at || (a.by ? 1 : -1));
    let waiting: number | null = null; // time of the first message nobody answered yet
    for (const e of events) {
      if (!e.by) {
        waiting ??= e.at;
        continue;
      }
      const wait = waiting === null ? null : e.at - waiting;
      waiting = null;
      if (e.at < from.getTime()) continue;
      const p = people.get(e.by) || { chats: new Set<string>(), replies: 0, waits: [] };
      p.chats.add(key);
      p.replies++;
      if (wait !== null) p.waits.push(wait);
      people.set(e.by, p);
    }
  }
  return [...people].map(([id, p]) => ({
    id, chats: p.chats.size, replies: p.replies, answered: p.waits.length,
    usualMs: median(p.waits),
    within5: p.waits.length ? Math.round((p.waits.filter((w) => w <= 5 * 60_000).length / p.waits.length) * 100) : null,
  }));
}

export async function teamStats(userIds: unknown[], from: Date, to: Date) {
  const fields = "phone whatsappPhoneNumberId createdAt sentBy";
  const back = new Date(from.getTime() - LOOK_BACK);
  const replies = (await Message.find({ userId: { $in: userIds }, sentBy: { $gt: "" }, createdAt: { $gte: back, $lte: to } }).sort({ createdAt: -1 }).limit(MOST_REPLIES).select(fields).lean()) as unknown as Row[];
  const phones = [...new Set(replies.map((r) => digits(r.phone)))];
  const parts: string[][] = [];
  for (let i = 0; i < phones.length; i += 400) parts.push(phones.slice(i, i + 400));
  const incoming: Row[] = [];
  // Four at a time, so a big team doesn't keep the database busy
  for (let i = 0; i < parts.length; i += 4) {
    const found = await Promise.all(parts.slice(i, i + 4).map((p) => Message.find({ userId: { $in: userIds }, phone: { $in: p.flatMap(phoneForms) }, direction: "in", createdAt: { $gte: back, $lte: to } }).select(fields).lean()));
    incoming.push(...(found.flat() as any[]));
  }
  return { members: countReplies(incoming, replies, from), cut: replies.length >= MOST_REPLIES };
}

/** First day that has counted replies for this team */
export async function countedSince(userIds: unknown[]): Promise<Date | null> {
  const first: any = await Message.findOne({ userId: { $in: userIds }, sentBy: { $gt: "" } }).sort({ createdAt: 1 }).select("createdAt").lean();
  return first?.createdAt || null;
}
