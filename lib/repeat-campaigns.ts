/* eslint-disable @typescript-eslint/no-explicit-any */
/** Repeating campaigns: at each time a copy of the campaign is made and started like a planned one. */
import Campaign from "@/models/Campaign";
import RepeatCampaign from "@/models/RepeatCampaign";
import { freeName, part } from "@/lib/ab-test";
import { addAlert } from "@/lib/alerts";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { startCampaign } from "@/lib/start-campaign";

const SHIFT = 5.5 * 3600_000, DAY = 86400_000;
/** The server was off for longer than this: that time is left out */
const TOO_LATE = 6 * 3600_000;
export type Every = "day" | "week" | "month";

/** The next time after `from`, at the same time of day in India. */
export function nextTime(from: Date, every: Every, day: number): Date {
  if (every !== "month") return new Date(+from + (every === "day" ? DAY : 7 * DAY));
  const d = new Date(+from + SHIFT), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) - SHIFT);
}
export const dayOf = (at: Date) => new Date(+at + SHIFT).getUTCDate();

/** Sends the repeating campaigns whose time has come. */
export async function runRepeats(): Promise<number> {
  const now = new Date(), due: any[] = await RepeatCampaign.find({ on: true, nextAt: { $lte: now } }).sort({ nextAt: 1 }).limit(20).lean();
  let sent = 0;
  for (const r of due) {
    let next = nextTime(new Date(r.nextAt), r.every, r.day);
    while (+next <= +now) next = nextTime(next, r.every, r.day);
    const over = !!r.endAt && +next > +new Date(r.endAt);
    // Moved on first: two workers, or a restart in the middle, never send it twice
    const mine = await RepeatCampaign.updateOne({ _id: r._id, on: true, nextAt: r.nextAt }, { $set: { nextAt: next, ...(over ? { on: false } : {}) } });
    if (!mine.modifiedCount) continue;
    const note = +now - +new Date(r.nextAt) > TOO_LATE ? "The server was off at the planned time, so this one was left out." : await sendOne(r, now).catch((e: any) => String(e?.message || "It could not be sent."));
    if (!note) sent++;
    await RepeatCampaign.updateOne({ _id: r._id }, { $set: { note, ...(note ? {} : { lastAt: now }) }, ...(note ? {} : { $inc: { times: 1 } }) });
    if (note) await addAlert([r.userId], { key: `repeat:${r._id}:${+new Date(r.nextAt)}`, kind: "message", level: "danger", title: `Repeating campaign "${r.name}" was not sent`, text: note, link: "/campaigns/repeat" }, { whatsapp: false }).catch((e: any) => console.error("[repeat] alert:", e?.message));
  }
  return sent;
}

/** "" = started, else what went wrong */
async function sendOne(r: any, now: Date): Promise<string> {
  const c: any = await Campaign.findOne({ _id: r.campaignId, userId: r.userId }).lean();
  if (!c) return "The campaign was deleted.";
  const limit = await checkLimit(r.userId, "campaigns");
  if (!limit.allowed) return limit.message!;
  const label = new Date(+now + SHIFT).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const made: any = await Campaign.create(part(c, c.phoneNumbers.map((_: unknown, i: number) => i), await freeName(r.userId, `${r.name} (${label})`), { status: "scheduled", scheduledAt: now }));
  await incrementUsage(r.userId, "campaigns");
  const s = await startCampaign(String(made._id), r.userId, true);
  if (s.body.success) return "";
  await Campaign.updateOne({ _id: made._id, status: "scheduled" }, { $set: { status: "saved", scheduledAt: null, scheduleNote: s.body.message } });
  return s.body.message;
}
