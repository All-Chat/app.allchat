/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Campaign numbers for the list, reports and dashboard pages. Counting 50,000 people takes
 * time, so the numbers are saved: a page shows the saved ones at once and, when they are
 * old, the stats worker counts again (`refreshing` tells the page to ask once more).
 */
import mongoose from "mongoose";
import CampaignReport from "@/models/CampaignReport";
import CampaignStat from "@/models/CampaignStat";
import { handOver } from "@/lib/work/hand-over";

export interface SavedStats {
  sent: number; delivered: number; read: number; replied: number; failed: number; invalid: number; duplicate: number;
  docCount: number;
  /** Charged minus refunded. */
  charged: number;
}
const NAMES = ["sent", "delivered", "read", "replied", "failed", "invalid", "duplicate"] as const;
export const NO_STATS: SavedStats = { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, invalid: 0, duplicate: 0, docCount: 0, charged: 0 };

const RUNNING_MS = 5_000;
const OTHER_MS = 60_000;

/** Counts these campaigns now and saves the numbers. */
export async function refreshCampaignStats(ids: string[]): Promise<Map<string, SavedStats>> {
  const out = new Map<string, SavedStats>(ids.map((id) => [String(id), { ...NO_STATS }]));
  if (!ids.length) return out;
  const at = new Date();
  const rows: any[] = await CampaignReport.aggregate([
    { $match: { campaignId: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) } } },
    {
      $project: {
        campaignId: 1,
        chargedAmount: 1,
        // Someone who answered counts as "replied", whatever the delivery status says
        s: {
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
    { $group: { _id: { c: "$campaignId", s: "$s" }, n: { $sum: 1 }, charged: { $sum: "$chargedAmount" } } },
  ]).allowDiskUse(true);
  for (const r of rows) {
    const s = out.get(String(r._id.c))!;
    if ((NAMES as readonly string[]).includes(r._id.s)) (s as any)[r._id.s] += r.n;
    s.docCount += r.n;
    s.charged += r.charged || 0;
  }
  await CampaignStat.bulkWrite(
    [...out].map(([id, { docCount, charged, ...counts }]) => ({
      updateOne: { filter: { _id: new mongoose.Types.ObjectId(id) }, update: { $set: { counts, docCount, charged, at } }, upsert: true },
    })) as any,
    { ordered: false },
  );
  return out;
}

/** After a campaign is edited or deleted. */
export const forgetCampaignStats = (id: any) => CampaignStat.deleteOne({ _id: id });

/** For admin lists with hundreds of campaigns: an old, finished campaign hardly changes, so it is counted again rarely. */
const calmAge = (c: { status?: string; createdAt?: any }) => {
  if (c.status === "running") return 10_000;
  const days = (Date.now() - new Date(c.createdAt || 0).getTime()) / 86_400_000;
  return days < 3 ? 2 * 60_000 : days < 14 ? 3600_000 : 24 * 3600_000;
};

/**
 * With `calm`, nothing is counted while the page waits: a campaign without saved numbers is left out of `stats` and
 * counted by the worker, and `refreshing` tells the page to ask again.
 */
export async function readCampaignStats(campaigns: { _id: any; status?: string; completedAt?: any; createdAt?: any }[], opts: { calm?: boolean } = {}): Promise<{ stats: Map<string, SavedStats>; refreshing: boolean }> {
  const saved: any[] = await CampaignStat.find({ _id: { $in: campaigns.map((c) => c._id) } }).lean();
  const byId = new Map(saved.map((s) => [String(s._id), s]));
  const stats = new Map<string, SavedStats>();
  const missing: string[] = [];
  const old: string[] = [];
  for (const c of campaigns) {
    const id = String(c._id);
    const s = byId.get(id);
    if (!s) {
      missing.push(id);
      continue;
    }
    stats.set(id, { ...NO_STATS, ...s.counts, docCount: s.docCount, charged: s.charged });
    const at = new Date(s.at).getTime();
    const justFinished = c.completedAt && new Date(c.completedAt).getTime() > at;
    if (justFinished || Date.now() - at > (opts.calm ? calmAge(c) : c.status === "running" ? RUNNING_MS : OTHER_MS)) old.push(id);
  }
  if (opts.calm) old.push(...missing);
  // Never counted before: count now, so the page is right the first time
  else if (missing.length) for (const [id, s] of await refreshCampaignStats(missing)) stats.set(id, s);
  if (old.length) {
    // In small groups, so one big account doesn't keep a worker for long
    const groups: string[][] = [];
    for (let i = 0; i < old.length; i += 25) groups.push(old.slice(i, i + 25));
    await Promise.all(groups.map((ids) => handOver("stats", "campaign-stats", { ids }, `stats:${ids[0]}:${ids.length}`)));
  }
  return { stats, refreshing: old.length > 0 };
}
