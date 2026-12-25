/* eslint-disable @typescript-eslint/no-explicit-any */
/** Campaign test (A/B): two saved campaigns with the same people. Some get A, some get B, the rest get the better one. */
import AbTest from "@/models/AbTest";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import { refreshCampaignStats } from "@/lib/campaign-stats";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { startCampaign } from "@/lib/start-campaign";

export type Measure = "read" | "reply" | "click";
export const MIN_PEOPLE = 20;
const LEASE = 10 * 60_000;

/** Mixes the people and cuts off two equal test groups. */
export function split(count: number, percent: number, random = Math.random) {
  const all = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const half = Math.max(5, Math.round((count * percent) / 200));
  const up = (l: number[]) => l.sort((x, y) => x - y);
  return { a: up(all.slice(0, half)), b: up(all.slice(half, half * 2)), rest: up(all.slice(half * 2)) };
}

const PERSONAL = ["names", "mappedVariables", "additionalFieldsData"] as const;
const COPY = ["userId", "tenantId", "createdBy", "templateName", "templateCategory", "senderPhoneId", "variables", "trackLinks", "generateOtp", "otpLength", "languageCode", "additionalFields", "mediaUrl", "mediaType", "templateHeaderFormat", "consent"] as const;
/** The same campaign for only some of its people. */
export function part(c: any, places: number[], name: string, more: Record<string, unknown> = {}) {
  const out: Record<string, any> = { name, status: "saved", scheduledAt: null, totalMessages: places.length, phoneNumbers: places.map((i) => c.phoneNumbers[i]) };
  for (const f of COPY) if (c[f] !== undefined) out[f] = c[f];
  for (const f of PERSONAL) out[f] = c[f]?.length ? places.map((i) => c[f][i] ?? (f === "names" ? "" : [])) : [];
  return { ...out, ...more };
}

/** The first name that is free: "Diwali (test A)", "Diwali (test A 2)"… */
export async function freeName(userId: string, base: string) {
  for (let i = 1; ; i++) {
    const name = i === 1 ? base : /\)$/.test(base) ? base.replace(/\)$/, ` ${i})`) : `${base} ${i}`;
    if (i > 50 || !(await Campaign.exists({ userId, name }))) return name;
  }
}

export async function startTest(o: { userId: string; a: string; b: string; percent: number; hours: number; by: Measure }) {
  const [a, b]: any[] = await Promise.all([o.a, o.b].map((id) => Campaign.findOne({ _id: id, userId: o.userId, status: "saved" }).lean()));
  if (!a || !b) throw new Error("Choose two saved campaigns that are not started yet.");
  if (String(a._id) === String(b._id)) throw new Error("Choose two different campaigns.");
  if (o.by === "click" && !(a.trackLinks && b.trackLinks)) throw new Error("Clicks are only counted when “Count link clicks” is on in both campaigns.");
  const placeB = new Map<string, number>(b.phoneNumbers.map((p: string, i: number) => [p, i]));
  // Only people who are in both lists can get either version
  const both = (a.phoneNumbers as string[]).map((p, i) => [p, i] as const).filter(([p]) => placeB.has(p)).map(([, i]) => i);
  if (both.length !== a.phoneNumbers.length || a.phoneNumbers.length !== b.phoneNumbers.length) throw new Error("Both campaigns must have the same people. Tip: copy campaign A, change the message, and save it as campaign B.");
  if (both.length < MIN_PEOPLE) throw new Error(`A test needs at least ${MIN_PEOPLE} people.`);
  const [limit, room] = await Promise.all([checkLimit(o.userId, "abTests"), checkLimit(o.userId, "campaigns")]);
  if (!limit.allowed) throw new Error(limit.message);
  if (room.remaining < 3) throw new Error("A test makes 3 campaigns, and your limit for campaigns is too low for that.");

  const g = split(both.length, o.percent), base = String(a.name);
  const inB = (places: number[]) => places.map((i) => placeB.get(a.phoneNumbers[i])!);
  const testA: any = await Campaign.create(part(a, g.a, await freeName(o.userId, `${base} (test A)`)));
  const testB: any = await Campaign.create(part(b, inB(g.b), await freeName(o.userId, `${base} (test B)`)));
  const drop = () => Campaign.deleteMany({ _id: { $in: [testA._id, testB._id] }, status: "saved" });
  const test: any = await AbTest.create({ userId: o.userId, name: base, a: String(a._id), b: String(b._id), testA: String(testA._id), testB: String(testB._id), rest: g.rest, tested: g.a.length + g.b.length, by: o.by, decideAt: new Date(Date.now() + o.hours * 3600_000) });
  const first = await startCampaign(String(testA._id), o.userId);
  if (!first.body.success) {
    await Promise.all([drop(), AbTest.deleteOne({ _id: test._id })]);
    throw new Error(first.body.message);
  }
  const second = await startCampaign(String(testB._id), o.userId);
  if (!second.body.success) await AbTest.updateOne({ _id: test._id }, { $set: { status: "problem", note: `Version B did not start: ${second.body.message} Start “${testB.name}” in Campaign Lists, then choose the winner here yourself.` } });
  await Promise.all([incrementUsage(o.userId, "abTests"), incrementUsage(o.userId, "campaigns", 2)]);
  return test;
}

/** How good both versions are now, from 0 to 1. */
export async function rates(t: { testA: string; testB: string; by: Measure }) {
  const stats = await refreshCampaignStats([t.testA, t.testB]);
  const rate = async (id: string) => {
    const s = stats.get(id)!, people = Math.max(1, s.docCount);
    if (t.by === "click") return (await CampaignReport.countDocuments({ campaignId: id, clicks: { $gt: 0 } })) / people;
    return (t.by === "reply" ? s.replied : s.read + s.replied) / people;
  };
  const [a, b] = await Promise.all([rate(t.testA), rate(t.testB)]);
  return { a, b };
}

/** Sends the winner to the rest. Without `winner` the better one is chosen; the same = A. */
export async function finishTest(id: unknown, winner?: "a" | "b"): Promise<"done" | "problem" | "busy"> {
  const now = new Date();
  // One at a time: a click and the timer can come together
  const t: any = await AbTest.findOneAndUpdate(
    { _id: id, final: "", $or: [{ status: { $in: ["running", "problem"] } }, { status: "deciding", lockedAt: { $lt: new Date(+now - LEASE) } }] },
    { $set: { status: "deciding", lockedAt: now } }, { returnDocument: "after" },
  ).lean();
  if (!t) return "busy";
  const problem = async (note: string) => { await AbTest.updateOne({ _id: t._id }, { $set: { status: "problem", note } }); return "problem" as const; };
  try {
    const r = await rates(t), win = winner || (r.b > r.a ? "b" : "a");
    await AbTest.updateOne({ _id: t._id }, { $set: { rateA: r.a, rateB: r.b, winner: win } });
    const [a, c]: any[] = await Promise.all([Campaign.findById(t.a).lean(), Campaign.findById(win === "a" ? t.a : t.b).lean()]);
    if (!a || !c) return problem("The campaign was deleted, so the rest could not be sent.");
    const place = new Map<string, number>(c.phoneNumbers.map((p: string, i: number) => [p, i]));
    const places = (t.rest as number[]).map((i) => place.get(a.phoneNumbers[i])).filter((i): i is number => i !== undefined);
    if (places.length !== t.rest.length) return problem("The list of people was changed after the test started, so the rest was not sent.");
    const made: any = await Campaign.create(part(c, places, await freeName(t.userId, `${t.name} (winner ${win.toUpperCase()})`), { status: "scheduled", scheduledAt: now }));
    await AbTest.updateOne({ _id: t._id }, { $set: { final: String(made._id) } });
    await incrementUsage(t.userId, "campaigns");
    const s = await startCampaign(String(made._id), t.userId, true);
    if (!s.body.success) {
      await Campaign.updateOne({ _id: made._id, status: "scheduled" }, { $set: { status: "saved", scheduledAt: null, scheduleNote: s.body.message } });
      return problem(`Version ${win.toUpperCase()} is better, but it did not start: ${s.body.message} Start “${made.name}” in Campaign Lists.`);
    }
    await AbTest.updateOne({ _id: t._id }, { $set: { status: "done", note: "" } });
    return "done";
  } catch (e: any) {
    console.error("[ab test]", e?.message);
    return problem("Something went wrong. Please choose the winner yourself.");
  }
}

/** The timer (worker): tests whose time is over. */
export async function runDueTests(): Promise<number> {
  const due: any[] = await AbTest.find({ status: { $in: ["running", "deciding"] }, final: "", decideAt: { $lte: new Date() } }).limit(20).lean();
  let done = 0;
  for (const t of due) {
    const open: any[] = await Campaign.find({ _id: { $in: [t.testA, t.testB] } }).select("status").lean();
    // Still sending: look again a bit later
    if (open.some((c) => c.status === "running")) { await AbTest.updateOne({ _id: t._id }, { $set: { decideAt: new Date(Date.now() + 10 * 60_000) } }); continue; }
    if ((await finishTest(t._id)) === "done") done++;
  }
  return done;
}
