/* eslint-disable @typescript-eslint/no-explicit-any */
/** Customers who wrote last and still wait for an answer. */
import ChatSetting from "@/models/ChatSetting";
import Contact from "@/models/Contact";
import Message from "@/models/Message";
import { digits, phoneForms } from "@/lib/chat-scope";

export type Waiting = { phone: string; number: string; name: string; text: string; since: Date };
const BACK = 3 * 24 * 3600_000, MOST = 500;

export async function waitingChats(userIds: unknown[], numbers: string[]): Promise<{ count: number; long: number; list: Waiting[] }> {
  if (!numbers.length) return { count: 0, long: 0, list: [] };
  const from = new Date(Date.now() - BACK), id = (n: string, p: unknown) => `${n}:${digits(p)}`;
  const wrote: any[] = await Message.aggregate([
    { $match: { whatsappPhoneNumberId: { $in: numbers }, direction: "in", createdAt: { $gt: from } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: { n: "$whatsappPhoneNumberId", p: "$phone" }, at: { $first: "$createdAt" }, text: { $first: "$text" } } },
    { $sort: { at: -1 } }, { $limit: MOST },
  ]);
  if (!wrote.length) return { count: 0, long: 0, list: [] };
  const phones = [...new Set(wrote.map((w) => digits(w._id.p)))];
  const [answers, states]: any[][] = await Promise.all([
    // A workflow or the AI Agent also answers; a campaign that went out at the same time doesn't
    Message.aggregate([
      { $match: { whatsappPhoneNumberId: { $in: numbers }, phone: { $in: phones.flatMap(phoneForms) }, direction: "out", createdAt: { $gt: from }, templateName: null, source: { $nin: ["away", "campaign"] } } },
      { $group: { _id: { n: "$whatsappPhoneNumberId", p: "$phone" }, at: { $max: "$createdAt" } } },
    ]),
    ChatSetting.find({ phoneNumberId: { $in: numbers }, phone: { $in: phones }, $or: [{ doneAt: { $ne: null } }, { blockedAt: { $ne: null } }] }).select("phoneNumberId phone doneAt blockedAt").lean(),
  ]);
  const last = new Map<string, number>();
  for (const a of answers) last.set(id(a._id.n, a._id.p), Math.max(last.get(id(a._id.n, a._id.p)) || 0, +new Date(a.at)));
  for (const s of states) last.set(id(s.phoneNumberId, s.phone), s.blockedAt ? Infinity : Math.max(last.get(id(s.phoneNumberId, s.phone)) || 0, +new Date(s.doneAt)));
  const open = wrote.filter((w) => +new Date(w.at) > (last.get(id(w._id.n, w._id.p)) || 0)).sort((a, b) => +new Date(a.at) - +new Date(b.at));
  const top = open.slice(0, 30);
  const people: any[] = await Contact.find({ userId: { $in: userIds }, phone: { $in: top.flatMap((w) => phoneForms(digits(w._id.p))) }, name: { $nin: ["", "Unknown"] } }).select("phone name").lean();
  const names = new Map(people.map((p) => [digits(p.phone), p.name]));
  return {
    count: open.length, long: open.filter((w) => Date.now() - +new Date(w.at) > 3600_000).length,
    list: top.map((w) => ({ phone: digits(w._id.p), number: w._id.n, name: names.get(digits(w._id.p)) || `+${digits(w._id.p)}`, text: String(w.text || "Photo, voice note or file").slice(0, 100), since: w.at })),
  };
}
