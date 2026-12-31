/* eslint-disable @typescript-eslint/no-explicit-any */
/** Times in the reports, with a pretend database.  Run: TZ=UTC npx tsx scripts/report-times-test.ts */
import assert from "node:assert/strict";

process.env.MONGODB_URI = "mongodb://127.0.0.1:1/never-used"; // never the real one
(globalThis as any).mongooseCache = { conn: {}, promise: null };
const list = (v: any): any => ({ sort: () => list(v), limit: () => list(v), select: () => list(v), lean: async () => structuredClone(v), then: (ok: any) => Promise.resolve(v).then(ok) });

async function main() {
  const { excelTime, replyTime, reportTime, sheetRow } = await import("../lib/report-rows");
  // 18:50 UTC is already the next day in India, whatever clock the server has
  const at = new Date("2026-12-30T18:50:38Z");
  assert.equal(excelTime(at), "2026-12-31 00:20:38");
  assert.match(reportTime(at.toISOString()), /^31 Dec 2026, 12:20\sam$/);
  for (const none of [null, undefined, "", "abc"]) assert.equal(excelTime(none) + reportTime(none), "");

  // A time that never came stays empty, and each reply has its own time
  const day = (h: number) => new Date(`2026-12-31T0${h}:00:00Z`);
  const row = sheetRow({ name: "A", phone: "91", status: "replied", replies: ["one", "two", "three"], replyTimes: [day(2), day(3)], repliedAt: day(3), readAt: null, additionalData: ["Delhi"] }, ["City"]);
  assert.deepEqual([row.City, row.status, row.deliveredTime, row.readTime], ["Delhi", "Replied (3)", "", ""]);
  assert.deepEqual([row["Reply 1 Time"], row["Reply 2 Time"], row["Reply 3 Time"], row["Reply 4 Time"]], ["", reportTime(day(2)), reportTime(day(3)), ""]);
  assert.deepEqual([replyTime({ replies: ["a", "b"], repliedAt: day(1) }, 0), replyTime({ replies: ["a", "b"], repliedAt: day(1) }, 1), replyTime({ reply: "a", repliedAt: day(1) }, 0)], [null, day(1), day(1)]);

  // Delivery news: the times of WhatsApp are kept, in any order, also after a reply
  const Message = (await import("../models/Message")).default as any;
  const CampaignReport = (await import("../models/CampaignReport")).default as any;
  const StatusUpdate = (await import("../models/StatusUpdate")).default as any;
  const { saveDeliveryUpdates, storeDeliveryUpdates } = await import("../lib/delivery-updates");
  let news: any[] = [];
  const report: any = { _id: "r1", sentWamid: "w1", status: "sent", deliveredAt: null, readAt: null };
  StatusUpdate.insertMany = async (d: any[]) => void (news = d.map((x, i) => ({ _id: `${i}`, tries: 1, ...x })));
  StatusUpdate.find = () => list(news);
  StatusUpdate.updateMany = StatusUpdate.bulkWrite = StatusUpdate.deleteMany = async () => ({});
  Message.find = () => list([{ whatsappMessageId: "w1", userId: "u" }]);
  Message.bulkWrite = async () => ({});
  CampaignReport.find = () => list([{ _id: "r1", sentWamid: "w1" }]);
  CampaignReport.bulkWrite = async (ops: any[]) => {
    for (const { updateOne: { filter, update } } of ops)
      if (Object.entries(filter).every(([k, v]: any) => (v?.$in ? v.$in.includes(report[k]) : (report[k] ?? null) === v))) Object.assign(report, update.$set);
  };
  const say = async (status: string, sec: number) => {
    await storeDeliveryUpdates("u", [{ id: "w1", status, timestamp: String(sec), recipient_id: "91" }]);
    await saveDeliveryUpdates();
  };
  await say("read", 1_798_700_100);
  await say("delivered", 1_798_700_050); // late
  assert.deepEqual([report.status, +report.readAt / 1000, +report.deliveredAt / 1000], ["read", 1_798_700_100, 1_798_700_050]);
  await say("delivered", 1_798_700_999); // again: the first time stays
  assert.equal(+report.deliveredAt / 1000, 1_798_700_050);
  Object.assign(report, { status: "replied", readAt: null, deliveredAt: null });
  await say("read", 1_798_700_100);
  assert.deepEqual([report.status, +report.readAt / 1000], ["replied", 1_798_700_100]);

  // Google Sheet campaign: a message from before is not a reply, and a reply has its own time
  const SheetCampaign = (await import("../models/SheetCampaign")).default as any;
  const SheetSyncConfig = (await import("../models/SheetSyncConfig")).default as any;
  const SheetMessage = (await import("../models/SheetMessage")).default as any;
  const { getSheetCampaignReportData } = await import("../lib/sheet-report-utils");
  const now = Date.now(), ago = (min: number) => new Date(now - min * 60_000);
  SheetCampaign.findById = async () => ({ userId: "u", createdAt: ago(100), toObject: () => ({}) });
  SheetSyncConfig.findById = async () => null;
  SheetMessage.find = () => list([{ _id: "m", phone: "919800000001", status: "read", createdAt: ago(60), whatsappMessageId: "w2" }]);
  Message.find = (q: any) => list(q.direction === "in" ? [{ phone: "919800000001", text: "before", createdAt: ago(80) }, { phone: "919800000001", text: "after", createdAt: ago(5) }] : []);
  const [m]: any[] = (await getSheetCampaignReportData("c"))!.messages;
  assert.deepEqual([m.status, m.replies, m.replyTimes], ["replied", ["after"], [ago(5)]]);
  // Replies count for 7 days after each message, not only today; a message that failed has no reply
  const days = (d: number) => ago(d * 1440);
  SheetMessage.find = () => list([
    { _id: "b", phone: "9800000002", status: "sent", createdAt: days(10) }, // saved without 91
    { _id: "c", phone: "919800000003", status: "failed", createdAt: days(10) },
    { _id: "a", phone: "919800000001", status: "read", createdAt: days(20) },
  ]);
  let asked: any;
  Message.find = (q: any) => {
    if (q.direction !== "in") return list([]);
    asked = q;
    const all = [["919800000001", 14], ["919800000001", 12], ["919800000002", 3.01], ["919800000003", 9]].map(([phone, d]: any) => ({ phone, text: `day ${d}`, createdAt: days(d) }));
    return list(all.filter((x) => q.phone.$in.includes(x.phone) && x.createdAt >= q.createdAt.$gte && x.createdAt <= q.createdAt.$lte));
  };
  const seven: any[] = (await getSheetCampaignReportData("c"))!.messages;
  assert.deepEqual(Object.fromEntries(seven.map((x) => [x._id, [x.status, ...x.replies]])), { a: ["replied", "day 14"], b: ["replied", "day 3.01"], c: ["failed"] });
  assert(asked.createdAt.$gte <= days(20) && asked.createdAt.$lte >= days(3.01));
  console.log("report times: ok");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
