/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * "All campaigns combined" report for the three campaign types:
 *   campaigns – normal template campaigns (CampaignReport rows)
 *   drip      – drip campaigns (one message per sent step, see lib/drip-report)
 *   sheet     – Google Sheet campaigns (outbound SheetMessage rows)
 *
 * Every message is put in one final bucket: replied > read > delivered > sent,
 * or failed / pending. Delivered and Read totals are "reached at least" counts.
 */
import mongoose from "mongoose";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import DripCampaign from "@/models/DripCampaign";
import SheetCampaign from "@/models/SheetCampaign";
import { buildDripRows } from "@/lib/drip-report";
import { getSheetCampaignReportData } from "@/lib/sheet-report-utils";

export type ReportType = "campaigns" | "drip" | "sheet";
export const BUCKETS = ["replied", "read", "delivered", "sent", "failed", "pending"] as const;
type Bucket = (typeof BUCKETS)[number];
type Counts = Record<Bucket, number>;

const TZ = "Asia/Kolkata";
const empty = (): Counts => ({ replied: 0, read: 0, delivered: 0, sent: 0, failed: 0, pending: 0 });

function bucketOf(status: any): Bucket | null {
  const s = String(status || "").toLowerCase();
  if (s === "replied") return "replied";
  if (s === "read") return "read";
  if (s === "delivered") return "delivered";
  if (s === "sent" || s === "accepted") return "sent";
  if (["failed", "invalid", "duplicate", "undelivered", "error"].includes(s)) return "failed";
  if (s === "pending" || s === "queued" || s === "") return "pending";
  return null; // skipped / stopped: not a message
}

function dayKey(d: any) {
  const date = new Date(d);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD
}

type CampaignLine = { id: string; name: string; status: string; createdAt: string | null; contacts: number } & Counts;

class Acc {
  totals = empty();
  byDay = new Map<string, Counts>();
  campaigns: CampaignLine[] = [];
  add(line: CampaignLine | null, bucket: Bucket, n = 1, at?: any) {
    this.totals[bucket] += n;
    if (line) line[bucket] += n;
    const k = at ? dayKey(at) : null;
    if (k && bucket !== "pending") {
      if (!this.byDay.has(k)) this.byDay.set(k, empty());
      this.byDay.get(k)![bucket] += n;
    }
  }
}

function newLine(c: any, contacts = 0): CampaignLine {
  return {
    id: String(c._id),
    name: c.name || "Untitled",
    status: c.status || "",
    createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : null,
    contacts,
    ...empty(),
  };
}

// ---------------------------------------------------------------------------
async function normalCampaigns(userId: string, since: Date | null, acc: Acc) {
  const match: any = { userId: new mongoose.Types.ObjectId(userId) };
  if (since) match.createdAt = { $gte: since };
  const campaigns: any[] = await Campaign.find(match).select("name status createdAt totalMessages").sort({ createdAt: -1 }).lean();
  if (!campaigns.length) return;
  const ids = campaigns.map((c) => c._id);

  // Same "replied" rule as /api/campaigns/counts
  const agg: any[] = await CampaignReport.aggregate([
    { $match: { campaignId: { $in: ids } } },
    {
      $project: {
        campaignId: 1,
        day: { $dateToString: { format: "%Y-%m-%d", date: { $ifNull: ["$createdAt", new Date()] }, timezone: TZ } },
        status: {
          $cond: {
            if: {
              $or: [
                { $eq: [{ $toLower: { $ifNull: ["$status", ""] } }, "replied"] },
                { $gt: [{ $size: { $ifNull: ["$replies", []] } }, 0] },
                { $gt: [{ $strLenCP: { $ifNull: ["$reply", ""] } }, 0] },
              ],
            },
            then: "replied",
            else: { $toLower: { $ifNull: ["$status", "pending"] } },
          },
        },
      },
    },
    { $group: { _id: { c: "$campaignId", s: "$status", d: "$day" }, n: { $sum: 1 } } },
  ]);

  const lines = new Map(campaigns.map((c) => [String(c._id), newLine(c)]));
  const docs = new Map<string, number>();
  for (const r of agg) {
    const id = String(r._id.c);
    docs.set(id, (docs.get(id) || 0) + r.n);
    const b = bucketOf(r._id.s);
    if (b) acc.add(lines.get(id) || null, b, r.n, b === "pending" ? null : r._id.d);
  }
  for (const c of campaigns) {
    const line = lines.get(String(c._id))!;
    const counted = docs.get(String(c._id)) || 0;
    line.contacts = Math.max(Number(c.totalMessages) || 0, counted);
    // Numbers not processed yet (no report row) are pending, like the campaign list shows
    const notYet = Math.max(0, (Number(c.totalMessages) || 0) - counted);
    if (notYet) acc.add(line, "pending", notYet);
    acc.campaigns.push(line);
  }
}

async function dripCampaigns(userId: string, since: Date | null, acc: Acc) {
  const match: any = { userId: new mongoose.Types.ObjectId(userId) };
  if (since) match.createdAt = { $gte: since };
  const campaigns: any[] = await DripCampaign.find(match).sort({ createdAt: -1 }).lean();
  for (const c of campaigns) {
    const rows = await buildDripRows(c);
    const line = newLine(c, rows.length);
    for (const row of rows) {
      for (const cell of row.steps) {
        // Each step that was (or will be) sent is one message
        const b = bucketOf(cell.status);
        if (!b) continue;
        if (b === "pending" && row.enrollmentStatus !== "active") continue;
        acc.add(line, b, 1, b === "pending" ? null : cell.at);
      }
    }
    acc.campaigns.push(line);
  }
}

async function sheetCampaigns(userId: string, since: Date | null, acc: Acc) {
  const match: any = { userId: String(userId) };
  if (since) match.createdAt = { $gte: since };
  const campaigns: any[] = await SheetCampaign.find(match).select("_id name status createdAt").sort({ createdAt: -1 }).lean();
  for (const c of campaigns) {
    const data: any = await getSheetCampaignReportData(String(c._id)).catch(() => null);
    const messages: any[] = data?.messages || [];
    const line = newLine(c, messages.length);
    for (const m of messages) {
      const b = bucketOf(m.status);
      if (b) acc.add(line, b, 1, b === "pending" ? null : m.createdAt);
    }
    acc.campaigns.push(line);
  }
}

/** Build the combined report. `days` = 0 means all time. */
export async function buildCombinedReport(userId: string, type: ReportType, days: number) {
  const since = days > 0 ? new Date(Date.now() - days * 86_400_000) : null;
  const acc = new Acc();
  if (type === "campaigns") await normalCampaigns(userId, since, acc);
  else if (type === "drip") await dripCampaigns(userId, since, acc);
  else await sheetCampaigns(userId, since, acc);

  // Daily timeline: the chosen range, or (all time) from the first activity, at most 180 days
  const today = new Date();
  let span = days > 0 ? days : 30;
  if (days <= 0 && acc.byDay.size) {
    const first = [...acc.byDay.keys()].sort()[0];
    const diff = Math.ceil((today.getTime() - new Date(first).getTime()) / 86_400_000) + 1;
    span = Math.min(180, Math.max(7, diff));
  }
  const timeline = Array.from({ length: span }, (_, i) => {
    const d = new Date(today.getTime() - (span - 1 - i) * 86_400_000);
    const key = dayKey(d)!;
    return { date: key, ...(acc.byDay.get(key) || empty()) };
  });

  const t = acc.totals;
  const messages = BUCKETS.reduce((s, b) => s + t[b], 0);
  return {
    type,
    days,
    totals: {
      campaigns: acc.campaigns.length,
      contacts: acc.campaigns.reduce((s, c) => s + c.contacts, 0),
      messages,
      sent: t.sent + t.delivered + t.read + t.replied, // went out successfully
      delivered: t.delivered + t.read + t.replied, // reached the phone (at least)
      read: t.read + t.replied, // opened (at least)
      replied: t.replied,
      failed: t.failed,
      pending: t.pending,
    },
    buckets: t,
    timeline,
    campaigns: acc.campaigns,
  };
}
