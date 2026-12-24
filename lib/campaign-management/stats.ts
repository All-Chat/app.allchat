/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Campaign Management: the one place this module reads campaign statistics and cost from.
 * The truth is CampaignReport (one record per recipient); Campaign.liveStats / totalDeducted are caches
 * that refreshCampaignCaches() rewrites from it.
 */
import mongoose from "mongoose";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import Message from "@/models/Message";
import User from "@/models/User";
import { Cache } from "@/lib/queue";
import { readCampaignStats, type SavedStats } from "@/lib/campaign-stats";
import { getPriceForRecipient } from "@/lib/billing";
import {
  BUCKETS, Counts, emptyCounts, deriveMetrics, round2, ReportLite, ReportEvidence,
} from "@/lib/campaign-management/plan";

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));

/** Same effective-status expression as app/api/campaigns/list. */
export const EFFECTIVE_STATUS_EXPR = {
  $cond: {
    if: {
      $or: [
        { $eq: [{ $toLower: { $ifNull: ["$status", ""] } }, "replied"] },
        { $gt: [{ $size: { $ifNull: ["$replies", []] } }, 0] },
        { $gt: [{ $strLenCP: { $convert: { input: "$reply", to: "string", onError: "", onNull: "" } } }, 0] },
      ],
    },
    then: "replied",
    else: { $toLower: { $ifNull: ["$status", "pending"] } },
  },
};

export interface CampaignStats {
  counts: Counts;
  docs: number;
  totalMessages: number;
  cost: number;
  metrics: ReturnType<typeof deriveMetrics>;
}

/** Stats for many campaigns at once, keyed by campaign id. */
export async function statsForCampaigns(campaigns: { _id: any; totalMessages?: number }[]): Promise<Record<string, CampaignStats>> {
  const out: Record<string, CampaignStats> = {};
  if (!campaigns.length) return out;
  const agg = await CampaignReport.aggregate([
    { $match: { campaignId: { $in: campaigns.map((c) => oid(c._id)) } } },
    { $project: { campaignId: 1, eff: EFFECTIVE_STATUS_EXPR, chargedAmount: 1 } },
    { $group: { _id: { c: "$campaignId", s: "$eff" }, n: { $sum: 1 }, cost: { $sum: { $ifNull: ["$chargedAmount", 0] } } } },
  ]);
  const tmp: Record<string, { counts: Counts; docs: number; cost: number }> = {};
  for (const row of agg) {
    const id = String(row._id.c);
    tmp[id] ||= { counts: emptyCounts(), docs: 0, cost: 0 };
    const s = (BUCKETS as readonly string[]).includes(row._id.s) ? row._id.s : "pending";
    (tmp[id].counts as any)[s] += row.n;
    tmp[id].docs += row.n;
    tmp[id].cost += row.cost || 0;
  }
  for (const c of campaigns) {
    const id = String(c._id);
    const t = tmp[id] || { counts: emptyCounts(), docs: 0, cost: 0 };
    const totalMessages = Number(c.totalMessages) || t.docs;
    // Recipients not yet written as report records are pending (same as the existing routes).
    const missing = Math.max(0, totalMessages - t.docs);
    out[id] = { counts: t.counts, docs: t.docs, totalMessages, cost: round2(t.cost), metrics: deriveMetrics(t.counts, missing) };
  }
  return out;
}

const BY_STATUS = ["sent", "delivered", "read", "replied", "failed", "invalid", "duplicate"] as const;

/** The same numbers as statsForCampaigns, from what was counted and saved before. */
export function statsFromSaved(s: SavedStats, totalMessages?: number): CampaignStats {
  const counts = emptyCounts();
  for (const k of BY_STATUS) counts[k] = Number(s[k]) || 0;
  counts.pending = Math.max(0, s.docCount - BY_STATUS.reduce((n, k) => n + counts[k], 0));
  const total = Number(totalMessages) || s.docCount;
  return { counts, docs: s.docCount, totalMessages: total, cost: round2(s.charged), metrics: deriveMetrics(counts, Math.max(0, total - s.docCount)) };
}

/**
 * Numbers for lists: the saved ones, at once. A campaign that was never counted shows the numbers kept on the campaign
 * itself until the worker has counted it. `refreshing` = ask again in a moment.
 */
export async function savedStatsFor(campaigns: any[]): Promise<{ stats: Record<string, CampaignStats>; refreshing: boolean }> {
  const { stats, refreshing } = await readCampaignStats(campaigns, { calm: true });
  const out: Record<string, CampaignStats> = {};
  for (const c of campaigns) {
    const id = String(c._id);
    const live = c.liveStats || {};
    const known = BY_STATUS.reduce((n, k) => n + (Number(live[k]) || 0), 0);
    const s = stats.get(id) || ({ ...Object.fromEntries(BY_STATUS.map((k) => [k, Number(live[k]) || 0])), docCount: known, charged: Number(c.totalDeducted) || 0 } as SavedStats);
    out[id] = statsFromSaved(s, c.totalMessages);
  }
  return { stats: out, refreshing };
}

/** Combined stats: add buckets, then derive rates from the sums (never average percentages). */
export function combineStats(list: CampaignStats[]) {
  const counts = emptyCounts();
  let missing = 0;
  let cost = 0;
  for (const s of list) {
    for (const k of BUCKETS) counts[k] += s.counts[k];
    missing += Math.max(0, s.totalMessages - s.docs);
    cost += s.cost;
  }
  return { counts, cost: round2(cost), metrics: deriveMetrics(counts, missing), campaigns: list.length };
}

/** The wallet that pays: the parent tenant for a sub-user (same rule as lib/billing getPayer). */
export async function resolvePayer(userId: any, session?: mongoose.ClientSession | null) {
  const user: any = await User.findById(userId).session(session || null).lean();
  if (!user) return null;
  if (user.parentTenantId) {
    const parent: any = await User.findOne({ tenantId: user.parentTenantId }).session(session || null).lean();
    if (parent) return parent;
  }
  return user;
}

export async function loadReports(campaignId: any): Promise<ReportLite[]> {
  const docs = await CampaignReport.find({ campaignId: oid(campaignId) })
    .select("_id phone status replies reply sentWamid charged chargedAmount createdAt")
    .lean();
  return docs.map((d: any) => ({ ...d, _id: String(d._id) }));
}

/** Evidence from the database: provider receipts (Message by wamid) and inbound replies. */
export async function gatherEvidence(campaign: any, reports: ReportLite[]): Promise<Map<string, ReportEvidence>> {
  const map = new Map<string, ReportEvidence>();
  const wamids = reports.map((r) => r.sentWamid).filter(Boolean) as string[];
  const receipts = new Map<string, string>();
  for (let i = 0; i < wamids.length; i += 5000) {
    const chunk = wamids.slice(i, i + 5000);
    const msgs = await Message.find({ whatsappMessageId: { $in: chunk }, direction: "out" }).select("whatsappMessageId status").lean();
    for (const m of msgs as any[]) receipts.set(m.whatsappMessageId, m.status);
  }
  // Inbound messages from the campaign's recipients after it was created
  const since = campaign.createdAt ? new Date(campaign.createdAt) : new Date(0);
  const phones = Array.from(new Set(reports.map((r) => String(r.phone || "").replace(/\D/g, "")).filter(Boolean)));
  const inbound = new Set<string>();
  for (let i = 0; i < phones.length; i += 5000) {
    const chunk = phones.slice(i, i + 5000);
    const rows = await Message.aggregate([
      { $match: { userId: oid(campaign.userId), direction: "in", createdAt: { $gte: since }, phone: { $in: chunk } } },
      { $group: { _id: "$phone" } },
    ]);
    for (const r of rows) inbound.add(String(r._id));
  }
  for (const r of reports) {
    map.set(String(r._id), {
      receiptStatus: r.sentWamid ? receipts.get(r.sentWamid) ?? null : null,
      hasInboundAfterSend: inbound.has(String(r.phone || "").replace(/\D/g, "")),
    });
  }
  return map;
}

/** Price for a record becoming billable: the existing pricing rule (recipient country, else category). */
export function pricer(payer: any, campaign: any) {
  return (r: ReportLite) => Number(getPriceForRecipient(payer, campaign.templateCategory || "MARKETING", r.phone)) || 0;
}

/** Rewrite the campaign's cached stats and cost from CampaignReport, so every existing screen agrees. */
export async function refreshCampaignCaches(campaignId: any, session?: mongoose.ClientSession | null) {
  const campaign: any = await Campaign.findById(campaignId).select("totalMessages").session(session || null).lean();
  if (!campaign) return null;
  const agg = await CampaignReport.aggregate([
    { $match: { campaignId: oid(campaignId) } },
    { $project: { eff: EFFECTIVE_STATUS_EXPR, chargedAmount: 1 } },
    { $group: { _id: "$eff", n: { $sum: 1 }, cost: { $sum: { $ifNull: ["$chargedAmount", 0] } } } },
  ]).session(session || null);
  const counts = emptyCounts();
  let docs = 0;
  let cost = 0;
  for (const row of agg) {
    const s = (BUCKETS as readonly string[]).includes(row._id) ? row._id : "pending";
    (counts as any)[s] += row.n;
    docs += row.n;
    cost += row.cost || 0;
  }
  const total = Number(campaign.totalMessages) || docs;
  const processed = counts.sent + counts.delivered + counts.read + counts.replied + counts.failed + counts.invalid + counts.duplicate;
  const liveStats = { total, ...counts, pending: Math.max(0, total - processed) };
  await Campaign.updateOne(
    { _id: oid(campaignId) },
    { $set: { liveStats, totalDeducted: round2(cost) } },
    { session: session || undefined },
  );
  return { liveStats, cost: round2(cost) };
}

/** Clear the cached billing/dashboard numbers the webhook also clears. */
export async function clearUserCaches(ids: any[]) {
  for (const id of ids.filter(Boolean).map(String)) {
    await Cache.deleteOne({ key: `billing:${id}` }).catch(() => {});
    await Cache.deleteOne({ key: `dashboard:${id}` }).catch(() => {});
  }
}
