/* eslint-disable @typescript-eslint/no-explicit-any */
/** Small jobs around chats, done by the worker: chats for later, late tickets, finished chats and the daily summary. */
import ChatOptions from "@/models/ChatOptions";
import ChatPayment from "@/models/ChatPayment";
import ChatRating from "@/models/ChatRating";
import ChatSetting from "@/models/ChatSetting";
import Message from "@/models/Message";
import Order from "@/models/Order";
import Quotation from "@/models/Quotation";
import Ticket from "@/models/Ticket";
import User from "@/models/User";
import { addAlert, sendAlertMessage, USER_FIELDS } from "@/lib/alerts";
import { teamOf } from "@/lib/assign";
import { numbersOf } from "@/lib/chat-scope";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { ownNumbers } from "@/lib/number-owners";
import { pushTo } from "@/lib/push";
import { rupees } from "@/lib/quote-math";
import { waitingChats } from "@/lib/waiting-chats";

/** "Remind me later": the chat comes back as open and unread. */
export async function wakeChats(): Promise<number> {
  const due: any[] = await ChatSetting.find({ snoozeUntil: { $ne: null, $lte: new Date() } }).limit(100).lean();
  let n = 0;
  for (const c of due) {
    const mine = await ChatSetting.updateOne({ _id: c._id, snoozeUntil: c.snoozeUntil }, { $set: { snoozeUntil: null, snoozeNote: "", doneAt: null, unread: Math.max(1, c.unread || 0) } });
    if (!mine.modifiedCount) continue;
    n++;
    const link = `/chat?phone=${c.phone}&number=${encodeURIComponent(c.phoneNumberId)}`, title = "Time to answer a chat", text = `${c.snoozeNote || "You wanted to come back to this chat"} (+${c.phone})`;
    if (!c.snoozeBy) continue;
    await addAlert([c.snoozeBy], { key: `later-chat:${c._id}:${+new Date(c.snoozeUntil)}`, kind: "message", title, text, link }, { whatsapp: false }).catch((e: any) => console.error("[later]", e?.message));
    await pushTo([c.snoozeBy], { title, body: text, url: link, tag: `later:${c._id}` }).catch(() => {});
  }
  return n;
}

/** Tickets that are open for too long. Told once; again when the ticket was opened again. */
export async function lateTickets(): Promise<number> {
  const accounts: any[] = await ChatOptions.find({ ticketHours: { $gt: 0 } }).select("key ticketHours ticketUrgentHours").lean();
  let n = 0;
  for (const a of accounts) {
    const late = (h: number) => ({ $lt: new Date(Date.now() - h * 3600_000) });
    const list: any[] = await Ticket.find({ key: a.key, status: "open", lateAt: null, $or: [{ urgent: false, openedAt: late(a.ticketHours) }, { urgent: true, openedAt: late(a.ticketUrgentHours || a.ticketHours) }] }).limit(50).lean();
    if (!list.length) continue;
    const main = (await teamOf(a.key)).find((m) => m.main);
    if (!main || !(await checkLimit(main.id, "ticketAlerts")).allowed) continue;
    for (const t of list) {
      if (!(await Ticket.updateOne({ _id: t._id, lateAt: null }, { $set: { lateAt: new Date() } }, { timestamps: false })).modifiedCount) continue;
      n++;
      const to = [...new Set([t.assignedTo, main.id].filter(Boolean))], title = `Ticket ${t.no} waits too long`, text = `${t.name || `+${t.phone}`}: ${t.title}`;
      await addAlert(to, { key: `late-ticket:${t._id}:${+new Date(t.openedAt)}`, kind: "message", level: "danger", title, text, link: "/tickets?status=late" }, { whatsapp: false }).catch((e: any) => console.error("[late ticket]", e?.message));
      await pushTo(to, { title, body: text, url: "/tickets?status=late", tag: `ticket:${t._id}` }).catch(() => {});
      await incrementUsage(main.id, "ticketAlerts");
    }
  }
  return n;
}

/** Chats where nobody wrote for some days are marked as Done. */
export async function finishQuietChats(): Promise<number> {
  const accounts: any[] = await ChatOptions.find({ autoDoneDays: { $gt: 0 } }).select("key autoDoneDays").lean();
  let n = 0;
  for (const a of accounts) {
    const team = await teamOf(a.key), users: any[] = await User.find({ _id: { $in: team.map((m) => m.id) } }).lean();
    const numbers = await ownNumbers({ userIds: users.map((u) => u._id), numbers: users.flatMap(numbersOf) }), before = new Date(Date.now() - a.autoDoneDays * 86400_000);
    const quiet: any[] = await ChatSetting.find({ phoneNumberId: { $in: numbers }, doneAt: null, blockedAt: null, snoozeUntil: null, lastInAt: { $ne: null, $lt: before } }).select("phoneNumberId phone").limit(500).lean();
    for (const c of quiet) {
      if (await Message.exists({ whatsappPhoneNumberId: c.phoneNumberId, phone: c.phone, createdAt: { $gte: before }, templateName: null })) continue;
      n += (await ChatSetting.updateOne({ _id: c._id, doneAt: null }, { $set: { doneAt: new Date(), doneByName: "AllChat", unread: 0 } })).modifiedCount;
    }
  }
  return n;
}

const local = (zone: string, at = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
};

export type Day = { wrote: number; got: number; sent: number; waiting: number; newTickets: number; openTickets: number; solved: number; quotes: number; quoteSum: number; paid: number; paidSum: number; orders: number; orderSum: number; stars: number; ratings: number };
/** What happened in the last 24 hours. */
export async function dayNumbers(key: string): Promise<Day> {
  const team = await teamOf(key), users: any[] = await User.find({ _id: { $in: team.map((m) => m.id) } }).lean(), ids = users.map((u) => u._id);
  const numbers = await ownNumbers({ userIds: ids, numbers: users.flatMap(numbersOf) }), from = new Date(Date.now() - 86400_000), since = { $gt: from }, on = { phoneNumberId: { $in: numbers } };
  const sum = (field: string) => [{ $group: { _id: null, n: { $sum: 1 }, total: { $sum: `$${field}` } } }];
  const [wrote, sent, waiting, newTickets, openTickets, solved, quotes, paid, orders, stars]: any[] = await Promise.all([
    Message.aggregate([{ $match: { whatsappPhoneNumberId: { $in: numbers }, direction: "in", createdAt: since } }, { $group: { _id: "$phone", n: { $sum: 1 } } }, { $group: { _id: null, people: { $sum: 1 }, n: { $sum: "$n" } } }]),
    Message.countDocuments({ whatsappPhoneNumberId: { $in: numbers }, direction: "out", templateName: null, createdAt: since }),
    waitingChats(ids, numbers), Ticket.countDocuments({ key, createdAt: since }), Ticket.countDocuments({ key, status: { $ne: "solved" } }), Ticket.countDocuments({ key, solvedAt: since }),
    Quotation.aggregate([{ $match: { key, answeredAt: since, status: { $in: ["accepted", "paid"] } } }, ...sum("total")]),
    ChatPayment.aggregate([{ $match: { ...on, status: "PAID", paidAt: since } }, ...sum("amount")]),
    Order.aggregate([{ $match: { userId: { $in: ids }, createdAt: since, status: { $ne: "CANCELLED" } } }, ...sum("total")]),
    ChatRating.aggregate([{ $match: { key, stars: { $gt: 0 }, answeredAt: since } }, { $group: { _id: null, n: { $sum: 1 }, avg: { $avg: "$stars" } } }]),
  ]);
  return { wrote: wrote[0]?.people || 0, got: wrote[0]?.n || 0, sent, waiting: waiting.count, newTickets, openTickets, solved, quotes: quotes[0]?.n || 0, quoteSum: quotes[0]?.total || 0, paid: paid[0]?.n || 0, paidSum: paid[0]?.total || 0, orders: orders[0]?.n || 0, orderSum: orders[0]?.total || 0, stars: stars[0]?.avg || 0, ratings: stars[0]?.n || 0 };
}
/** In one line: a WhatsApp template can't take new lines. Only what is not 0, except the chats. */
export function dayText(d: Day): string {
  const s = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
  return ["Your last 24 hours:", `${s(d.wrote, "customer")} wrote ${s(d.got, "message")}, you sent ${d.sent}.`, d.waiting ? `${s(d.waiting, "chat")} still ${d.waiting === 1 ? "waits" : "wait"} for an answer.` : "Nobody waits for an answer.",
    d.newTickets || d.openTickets || d.solved ? `Tickets: ${d.newTickets} new, ${d.solved} solved, ${d.openTickets} open.` : "", d.orders ? `${s(d.orders, "order")} for ${rupees(d.orderSum)}.` : "", d.quotes ? `${s(d.quotes, "quotation")} accepted (${rupees(d.quoteSum)}).` : "",
    d.paid ? `${s(d.paid, "payment")} received (${rupees(d.paidSum)}).` : "", d.ratings ? `Rating: ${d.stars.toFixed(1)} of 5 stars from ${d.ratings}.` : ""].filter(Boolean).join(" ");
}

/** Once a day, at the hour the account chose. */
export async function dailySummaries(): Promise<number> {
  const accounts: any[] = await ChatOptions.find({ dailyOn: true }).select("key dailyHour dailyLast awayZone").lean();
  let n = 0;
  for (const a of accounts) {
    const now = local(a.awayZone || "Asia/Kolkata");
    // Up to 3 hours late when the server was off, not in the middle of the night
    if (now.day === a.dailyLast || now.hour < a.dailyHour || now.hour > a.dailyHour + 3) continue;
    if (!(await ChatOptions.updateOne({ _id: a._id, dailyLast: a.dailyLast || "" }, { $set: { dailyLast: now.day } })).modifiedCount) continue;
    const main = (await teamOf(a.key)).find((m) => m.main), user: any = main && (await User.findById(main.id).select(USER_FIELDS).lean());
    if (!user || !(await checkLimit(main!.id, "dailySummaries")).allowed) continue;
    const text = dayText(await dayNumbers(a.key));
    const result = user.alerts?.whatsapp === false ? "Alerts to your WhatsApp are switched off in Settings → Alerts" : user.alerts?.phone ? await sendAlertMessage(user, text) : "Write your WhatsApp number in Settings → Alerts first";
    await ChatOptions.updateOne({ _id: a._id }, { $set: { dailyNote: result === "sent" ? "" : result } });
    await pushTo([main!.id], { title: "Your day in AllChat", body: text, url: "/tenant/report", tag: "daily" }).catch(() => {});
    await incrementUsage(main!.id, "dailySummaries");
    n++;
  }
  return n;
}
