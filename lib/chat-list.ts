/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The last message time of every chat, for the chat list.
 * The list used to read all messages again every 3 seconds. Now they are read once (only the index, not the messages),
 * kept in memory, and each question only adds what is new.
 */
import mongoose from "mongoose";
import Message from "@/models/Message";

export type Row = { userId: string; phone: string; number: string; in: boolean; at: number };
type Kept = { rows: Map<string, Row>; seen: number; full: number };
const AGAIN = 10 * 60_000; // read everything again: catches messages saved with an old date
const OVERLAP = 20_000; // a message can be saved a little later than its time
const MOST_NEW = 5000;
const kept = new Map<string, Promise<Kept>>();

export const addRow = (rows: Map<string, Row>, r: Row) => {
  const id = `${r.userId}|${r.phone}|${r.number}|${r.in}`, old = rows.get(id);
  if (!old || old.at < r.at) rows.set(id, r);
};

const oid = (id: string) => new mongoose.Types.ObjectId(id);
const lastTimes = (match: any) => Message.aggregate([{ $match: match }, { $group: { _id: { u: "$userId", p: "$phone", n: "$whatsappPhoneNumberId" }, at: { $max: "$createdAt" } } }]).allowDiskUse(true);
const rowOf = (g: any, isIn: boolean): Row => ({ userId: String(g._id.u), phone: String(g._id.p), number: String(g._id.n || ""), in: isIn, at: +new Date(g.at) });

async function readAll(userIds: string[]): Promise<Kept> {
  const now = Date.now(), k: Kept = { rows: new Map(), seen: now, full: now }, userId = { $in: userIds.map(oid) };
  for (const g of await lastTimes({ userId, direction: "in" })) addRow(k.rows, rowOf(g, true));
  const phones = [...new Set([...k.rows.values()].map((r) => r.phone))];
  // In parts, so one question never gets too big for the database
  for (let i = 0; i < phones.length; i += 5000) for (const g of await lastTimes({ userId, direction: "out", phone: { $in: phones.slice(i, i + 5000) } })) addRow(k.rows, rowOf(g, false));
  return k;
}

async function addNew(k: Kept, userIds: string[]): Promise<Kept> {
  const now = Date.now();
  const fresh: any[] = await Message.find({ userId: { $in: userIds.map(oid) }, createdAt: { $gt: new Date(k.seen - OVERLAP) } }).select("userId phone whatsappPhoneNumberId direction createdAt").limit(MOST_NEW).lean();
  if (fresh.length === MOST_NEW) return readAll(userIds);
  // Only people who wrote are in the list; the others are mostly campaign receivers
  const known = new Set([...k.rows.values()].map((r) => r.phone));
  for (const m of fresh) if (m.direction === "in") known.add(m.phone);
  for (const m of fresh) if (known.has(m.phone)) addRow(k.rows, { userId: String(m.userId), phone: m.phone, number: String(m.whatsappPhoneNumberId || ""), in: m.direction === "in", at: +new Date(m.createdAt) });
  k.seen = now;
  return k;
}

/** Forget it, after a chat was deleted */
export const forgetChatList = () => kept.clear();

const hits = (want: any, v: string) => want === undefined || (want?.$in ? want.$in.some((x: unknown) => String(x ?? "") === v) : String(want) === v);

/** The chats that fit `match` (lib/number-owners chatMatch), newest first. Only people who wrote at least once. */
export function chatsIn(rows: Iterable<Row>, match: { $or: any[] }) {
  const chats = new Map<string, { phone: string; at: number; lastIn: number }>();
  for (const r of rows) {
    if (!match.$or.some((c) => hits(c.userId, r.userId) && hits(c.whatsappPhoneNumberId, r.number))) continue;
    const c = chats.get(r.phone) || { phone: r.phone, at: 0, lastIn: 0 };
    c.at = Math.max(c.at, r.at);
    if (r.in) c.lastIn = Math.max(c.lastIn, r.at);
    chats.set(r.phone, c);
  }
  return [...chats.values()].filter((c) => c.lastIn).sort((a, b) => b.at - a.at);
}

export async function chatList(match: { $or: any[] }) {
  const userIds = [...new Set(match.$or.flatMap((c) => c.userId.$in.map(String)))].sort() as string[], key = userIds.join();
  const old = kept.get(key);
  // One after the other, so two questions at the same time don't read the same twice
  const next = (old ? old.then((k) => (Date.now() - k.full > AGAIN ? readAll(userIds) : Date.now() - k.seen < 1000 ? k : addNew(k, userIds))) : readAll(userIds));
  kept.delete(key);
  if (kept.size >= 200) kept.delete(kept.keys().next().value!);
  kept.set(key, next);
  next.catch(() => { if (kept.get(key) === next) kept.delete(key); });
  return chatsIn((await next).rows.values(), match);
}
