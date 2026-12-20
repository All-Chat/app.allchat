/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Campaign Management API (AllChat admin only: 2FA on, login < 12 h).
 *
 * GET  ?action=users&q=&filter=&sort=&page=&limit=          all users as cards
 * GET  ?action=campaigns&userId=&q=&status=&from=&to=&page=   one user's campaigns
 * GET  ?action=campaign&id=                                  one campaign: stats + adjustment history
 * GET  ?action=history&userId=&campaignId=&page=              adjustment history
 * POST {action:"combined", campaignIds?|userIds?}             combined stats + comparison
 * POST {action:"preview", campaignId, mode, targets?, reconciliationRef?}   dry run
 * POST {action:"apply", campaignId, mode, targets?, reconciliationRef?, reason, fingerprint, idempotencyKey}
 * POST {action:"rollback", adjustmentId, reason, idempotencyKey}
 * POST {action:"bulk-reconcile", campaignIds, reason, idempotencyKey}   provider-receipt reconcile for selected campaigns
 */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import CampaignAdjustment from "@/models/CampaignAdjustment";
import { statsForCampaigns, combineStats, EFFECTIVE_STATUS_EXPR } from "@/lib/campaign-management/stats";
import { BUCKETS, emptyCounts, deriveMetrics, round2 } from "@/lib/campaign-management/plan";
import { previewCorrection, applyCorrection, rollbackAdjustment, CorrectionError } from "@/lib/campaign-management/apply";

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const isId = (v: any) => typeof v === "string" && mongoose.isValidObjectId(v);
const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const clampInt = (v: any, d: number, min: number, max: number) => Math.min(max, Math.max(min, Number.parseInt(v, 10) || d));

async function guard() {
  const access = await adminAccess();
  if (access !== "ok") return { res: NextResponse.json(adminDenied(access), { status: 403 }) };
  const session: any = await getServerSession(authOptions);
  const u = session?.user || {};
  return { admin: { id: String(u.originalId || u.id), name: String(u.originalName || u.name || "AllChat") } };
}

function fail(e: any) {
  if (e instanceof CorrectionError) return NextResponse.json({ success: false, message: e.message }, { status: e.status });
  console.error("[campaign-management]", e);
  return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 });
}

// ─────────────────────────── users ───────────────────────────
async function listUsers(sp: URLSearchParams) {
  const q = (sp.get("q") || "").trim();
  const filter = sp.get("filter") || "all";
  const sort = sp.get("sort") || "spending";
  const page = clampInt(sp.get("page"), 1, 1, 100000);
  const limit = clampInt(sp.get("limit"), 24, 1, 100);

  const userQuery: any = {};
  if (q) {
    const rx = new RegExp(escapeRx(q), "i");
    userQuery.$or = [{ name: rx }, { email: rx }, { tenantId: rx }];
    if (isId(q)) userQuery.$or.push({ _id: oid(q) });
  }
  if (filter === "tenant") userQuery.isTenant = true;
  if (filter === "subuser") userQuery.parentTenantId = { $nin: [null, ""] };
  if (filter === "suspended") userQuery.accountStatus = "suspended";

  const [users, campAgg] = await Promise.all([
    User.find(userQuery).select("_id name email tenantId parentTenantId isTenant balance accountStatus createdAt").lean(),
    Campaign.aggregate([
      { $group: { _id: "$userId", campaigns: { $sum: 1 }, spend: { $sum: { $ifNull: ["$totalDeducted", 0] } }, messages: { $sum: { $ifNull: ["$totalMessages", 0] } } } },
    ]),
  ]);
  const campMap = new Map(campAgg.map((c: any) => [String(c._id), c]));
  // Shared wallet: a sub-user's balance is its parent tenant's
  const tenantIds = Array.from(new Set((users as any[]).map((u) => u.parentTenantId).filter(Boolean)));
  const parents = tenantIds.length ? await User.find({ tenantId: { $in: tenantIds } }).select("tenantId balance").lean() : [];
  const parentBal = new Map((parents as any[]).map((p) => [p.tenantId, p.balance || 0]));

  let rows = (users as any[]).map((u) => {
    const c: any = campMap.get(String(u._id)) || {};
    return {
      _id: String(u._id),
      name: u.name || "(no name)",
      email: u.email || "",
      accountId: u.tenantId || String(u._id),
      role: u.parentTenantId ? "Sub-user" : u.isTenant ? "Tenant" : "User",
      accountStatus: u.accountStatus || "active",
      balance: round2(u.parentTenantId && parentBal.has(u.parentTenantId) ? parentBal.get(u.parentTenantId) : u.balance || 0),
      sharedWallet: !!u.parentTenantId,
      campaigns: c.campaigns || 0,
      totalMessages: c.messages || 0,
      spendCached: round2(c.spend || 0),
      createdAt: u.createdAt || null,
    };
  });
  if (filter === "with-campaigns") rows = rows.filter((r) => r.campaigns > 0);
  if (filter === "no-campaigns") rows = rows.filter((r) => r.campaigns === 0);
  const sorters: Record<string, (a: any, b: any) => number> = {
    spending: (a, b) => b.spendCached - a.spendCached,
    "spending-asc": (a, b) => a.spendCached - b.spendCached,
    campaigns: (a, b) => b.campaigns - a.campaigns,
    "campaigns-asc": (a, b) => a.campaigns - b.campaigns,
    balance: (a, b) => b.balance - a.balance,
    name: (a, b) => a.name.localeCompare(b.name),
    newest: (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
  };
  rows.sort(sorters[sort] || sorters.spending);
  const total = rows.length;
  const pageRows = rows.slice((page - 1) * limit, page * limit);

  // Delivery figures and spend from the per-recipient records (the truth) for this page only
  const ids = pageRows.filter((r) => r.campaigns > 0).map((r) => oid(r._id));
  const agg = ids.length
    ? await CampaignReport.aggregate([
        { $match: { userId: { $in: ids } } },
        { $project: { userId: 1, eff: EFFECTIVE_STATUS_EXPR, chargedAmount: 1 } },
        { $group: { _id: { u: "$userId", s: "$eff" }, n: { $sum: 1 }, cost: { $sum: { $ifNull: ["$chargedAmount", 0] } } } },
      ])
    : [];
  const per: Record<string, { counts: any; cost: number }> = {};
  for (const row of agg) {
    const id = String(row._id.u);
    per[id] ||= { counts: emptyCounts(), cost: 0 };
    const s = (BUCKETS as readonly string[]).includes(row._id.s) ? row._id.s : "pending";
    per[id].counts[s] += row.n;
    per[id].cost += row.cost || 0;
  }
  const out = pageRows.map((r) => {
    const p = per[r._id] || { counts: emptyCounts(), cost: 0 };
    const m = deriveMetrics(p.counts);
    return { ...r, sent: m.accepted, delivered: m.deliveredCum, failed: m.failedCum, spend: round2(p.cost) };
  });
  return { users: out, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

// ─────────────────────────── campaigns ───────────────────────────
async function listCampaigns(sp: URLSearchParams) {
  const userId = sp.get("userId");
  if (!isId(userId)) throw new CorrectionError("Invalid user id");
  const page = clampInt(sp.get("page"), 1, 1, 100000);
  const limit = clampInt(sp.get("limit"), 24, 1, 100);
  const query: any = { userId: oid(userId) };
  const q = (sp.get("q") || "").trim();
  if (q) query.$or = [{ name: new RegExp(escapeRx(q), "i") }, { templateName: new RegExp(escapeRx(q), "i") }];
  const status = sp.get("status");
  if (status && status !== "all") query.status = status;
  const from = sp.get("from");
  const to = sp.get("to");
  if (from || to) {
    query.createdAt = {};
    if (from && !Number.isNaN(Date.parse(from))) query.createdAt.$gte = new Date(from);
    if (to && !Number.isNaN(Date.parse(to))) query.createdAt.$lte = new Date(new Date(to).getTime() + 86399999);
  }
  const user: any = await User.findById(userId).select("_id name email tenantId parentTenantId balance").lean();
  if (!user) throw new CorrectionError("User not found", 404);
  const [campaigns, total] = await Promise.all([
    Campaign.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .select("_id name templateName templateCategory status totalMessages createdAt").lean(),
    Campaign.countDocuments(query),
  ]);
  const stats = await statsForCampaigns(campaigns as any[]);
  return {
    user: { _id: String(user._id), name: user.name, email: user.email, accountId: user.tenantId || String(user._id) },
    campaigns: (campaigns as any[]).map((c) => ({ ...c, _id: String(c._id), stats: stats[String(c._id)] })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)),
  };
}

async function campaignDetail(sp: URLSearchParams) {
  const id = sp.get("id");
  if (!isId(id)) throw new CorrectionError("Invalid campaign id");
  const c: any = await Campaign.findById(id)
    .select("_id userId name templateName templateCategory status totalMessages createdAt scheduledAt").lean();
  if (!c) throw new CorrectionError("Campaign not found", 404);
  const [stats, user, history] = await Promise.all([
    statsForCampaigns([c]),
    User.findById(c.userId).select("_id name email tenantId").lean(),
    CampaignAdjustment.find({ campaignId: c._id }).sort({ createdAt: -1 }).limit(50).select("-changes").lean(),
  ]);
  return {
    campaign: { ...c, _id: String(c._id), userId: String(c.userId) },
    user,
    stats: stats[String(c._id)],
    locked: ["running", "scheduled"].includes(c.status),
    history,
  };
}

async function listHistory(sp: URLSearchParams) {
  const page = clampInt(sp.get("page"), 1, 1, 100000);
  const limit = clampInt(sp.get("limit"), 50, 1, 200);
  const q: any = {};
  if (isId(sp.get("userId"))) q.userId = oid(sp.get("userId"));
  if (isId(sp.get("campaignId"))) q.campaignId = oid(sp.get("campaignId"));
  const withChanges = sp.get("adjustmentId");
  if (isId(withChanges)) {
    const adj = await CampaignAdjustment.findById(withChanges).lean();
    return { adjustment: adj };
  }
  const [rows, total] = await Promise.all([
    CampaignAdjustment.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select("-changes").lean(),
    CampaignAdjustment.countDocuments(q),
  ]);
  return { history: rows, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

async function combined(body: any) {
  let campaignIds: string[] = Array.isArray(body.campaignIds) ? body.campaignIds.filter(isId) : [];
  const userIds: string[] = Array.isArray(body.userIds) ? body.userIds.filter(isId) : [];
  if (!campaignIds.length && userIds.length) {
    const cs = await Campaign.find({ userId: { $in: userIds.map(oid) } }).select("_id").lean();
    campaignIds = (cs as any[]).map((c) => String(c._id));
  }
  if (!campaignIds.length) throw new CorrectionError("Select at least one campaign or user");
  if (campaignIds.length > 2000) throw new CorrectionError("Select at most 2000 campaigns at a time");
  const campaigns: any[] = await Campaign.find({ _id: { $in: campaignIds.map(oid) } })
    .select("_id userId name templateName status totalMessages createdAt").lean();
  const stats = await statsForCampaigns(campaigns);
  const list = campaigns.map((c) => stats[String(c._id)]);
  return {
    combined: combineStats(list),
    campaigns: campaigns.map((c) => ({ _id: String(c._id), userId: String(c.userId), name: c.name, status: c.status, createdAt: c.createdAt, stats: stats[String(c._id)] })),
  };
}

export async function GET(req: Request) {
  try {
    const g = await guard();
    if (g.res) return g.res;
    await connectDB();
    const sp = new URL(req.url).searchParams;
    const action = sp.get("action") || "users";
    if (action === "users") return NextResponse.json({ success: true, ...(await listUsers(sp)) });
    if (action === "campaigns") return NextResponse.json({ success: true, ...(await listCampaigns(sp)) });
    if (action === "campaign") return NextResponse.json({ success: true, ...(await campaignDetail(sp)) });
    if (action === "history") return NextResponse.json({ success: true, ...(await listHistory(sp)) });
    return NextResponse.json({ success: false, message: "Unknown action" }, { status: 400 });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const g = await guard();
    if (g.res) return g.res;
    const admin = g.admin!;
    await connectDB();
    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const input = {
      mode: body.mode === "targets" ? "targets" : "reconcile",
      targets: body.targets,
      reason: String(body.reason || ""),
      reconciliationRef: String(body.reconciliationRef || ""),
    } as const;

    if (action === "combined") return NextResponse.json({ success: true, ...(await combined(body)) });

    if (action === "preview") {
      if (!isId(body.campaignId)) throw new CorrectionError("Invalid campaign id");
      const p = await previewCorrection(body.campaignId, input);
      // Send at most 500 record-level changes to the browser; the full list is saved with the adjustment.
      return NextResponse.json({ success: true, ...p, plan: { ...p.plan, changes: p.plan.changes.slice(0, 500), changeCount: p.plan.changes.length } });
    }

    if (action === "apply") {
      if (!isId(body.campaignId)) throw new CorrectionError("Invalid campaign id");
      if (body.confirm !== true) throw new CorrectionError("Confirm the correction before saving.");
      const r = await applyCorrection(body.campaignId, { ...input, fingerprint: String(body.fingerprint || ""), idempotencyKey: String(body.idempotencyKey || "") }, admin);
      return NextResponse.json({ success: true, ...r, plan: { ...r.plan, changes: r.plan.changes.slice(0, 50), changeCount: r.plan.changes.length } });
    }

    if (action === "rollback") {
      if (body.confirm !== true) throw new CorrectionError("Confirm the rollback first.");
      const r = await rollbackAdjustment(String(body.adjustmentId || ""), String(body.reason || ""), String(body.idempotencyKey || ""), admin);
      return NextResponse.json({ success: true, ...r });
    }

    if (action === "bulk-reconcile") {
      const ids: string[] = Array.isArray(body.campaignIds) ? body.campaignIds.filter(isId) : [];
      if (!ids.length) throw new CorrectionError("Select at least one campaign");
      if (ids.length > 200) throw new CorrectionError("Select at most 200 campaigns at a time");
      const dryRun = body.dryRun !== false;
      if (!dryRun && body.confirm !== true) throw new CorrectionError("Confirm the bulk correction first.");
      const key = String(body.idempotencyKey || "");
      if (!dryRun && key.length < 8) throw new CorrectionError("Missing idempotency key");
      const results: any[] = [];
      for (const id of ids) {
        try {
          const p = await previewCorrection(id, { mode: "reconcile", reason: input.reason });
          const row: any = { campaignId: id, name: p.campaign.name, changes: p.plan.changes.length, delta: p.plan.delta, before: p.plan.before, after: p.plan.after, canApply: p.canApply, warnings: p.warnings };
          if (!dryRun && p.canApply) {
            const r = await applyCorrection(id, { mode: "reconcile", reason: input.reason, fingerprint: p.fingerprint, idempotencyKey: `${key}:${id}` }, admin);
            row.applied = true;
            row.adjustmentId = r.adjustmentId;
            row.transactionId = r.transactionId;
          }
          results.push(row);
        } catch (e: any) {
          results.push({ campaignId: id, error: e?.message || "Failed" });
        }
      }
      return NextResponse.json({ success: true, dryRun, results, totalDelta: round2(results.reduce((s, r) => s + (Number(r.delta) || 0), 0)) });
    }

    return NextResponse.json({ success: false, message: "Unknown action" }, { status: 400 });
  } catch (e) {
    return fail(e);
  }
}
