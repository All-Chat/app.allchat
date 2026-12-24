/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Campaign Management: preview (dry run), apply and roll back statistics corrections.
 *
 * Safety:
 *  - Plans are recomputed on the server at apply time and must match what the admin reviewed (fingerprint).
 *  - Each submit carries an idempotency key (unique index): a double click can't apply twice.
 *  - Recipient records only change if they are still in the state the plan expects.
 *  - Inside a MongoDB transaction when the server supports one; otherwise each step is guarded and
 *    already-made record changes are put back if a later record doesn't match.
 *  - Original transactions are never edited: each financial change is its own Transaction.
 */
import mongoose from "mongoose";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import CampaignAdjustment from "@/models/CampaignAdjustment";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import {
  Counts, Plan, PlannedChange, planReconcile, planTargets, planFingerprint, reverseChanges, round2, countReports,
} from "@/lib/campaign-management/plan";
import {
  loadReports, gatherEvidence, resolvePayer, pricer, refreshCampaignCaches, clearUserCaches,
} from "@/lib/campaign-management/stats";
import { refreshCampaignStats } from "@/lib/campaign-stats";

export class CorrectionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const LOCKED_STATUSES = ["running", "scheduled"];

export interface CorrectionInput {
  mode: "reconcile" | "targets";
  targets?: Partial<Counts>;
  reason: string;
  reconciliationRef?: string;
}

export interface Admin {
  id: string;
  name: string;
}

async function loadContext(campaignId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(campaignId)) throw new CorrectionError("Invalid campaign id");
  const campaign: any = await Campaign.findById(campaignId)
    .select("_id userId name templateName templateCategory status totalMessages createdAt")
    .lean();
  if (!campaign) throw new CorrectionError("Campaign not found", 404);
  const payer = await resolvePayer(campaign.userId);
  if (!payer) throw new CorrectionError("The campaign's owner account no longer exists", 404);
  return { campaign, payer };
}

/** Build the plan. Nothing is written. */
export async function previewCorrection(campaignId: string, input: CorrectionInput) {
  const { campaign, payer } = await loadContext(campaignId);
  const reports = await loadReports(campaignId);
  const evidence = await gatherEvidence(campaign, reports);
  const priceFor = pricer(payer, campaign);
  const ref = String(input.reconciliationRef || "").trim() || null;
  const plan: Plan =
    input.mode === "reconcile"
      ? planReconcile(reports, evidence, priceFor)
      : planTargets(reports, input.targets || {}, evidence, priceFor, ref);
  const warnings: string[] = [];
  if (LOCKED_STATUSES.includes(campaign.status)) {
    warnings.push(`This campaign is ${campaign.status}. Wait until it stops before correcting it.`);
  }
  return {
    campaign: { _id: String(campaign._id), name: campaign.name, status: campaign.status, userId: String(campaign.userId) },
    payer: { _id: String(payer._id), name: payer.name, balance: round2(payer.balance || 0) },
    plan,
    fingerprint: planFingerprint(plan),
    canApply: plan.errors.length === 0 && plan.changes.length > 0 && !LOCKED_STATUSES.includes(campaign.status),
    warnings,
  };
}

function isNoTransactionSupport(e: any) {
  const msg = String(e?.message || "");
  return e?.code === 20 || /Transaction numbers are only allowed|replica set|does not support transactions/i.test(msg);
}

/**
 * Write one set of changes + money movement. Throws CorrectionError("...", 409) on any mismatch.
 * Runs inside `session` when given; otherwise guarded and compensated.
 */
async function writeChanges(
  session: mongoose.ClientSession | null,
  args: {
    adjustmentId: any;
    campaign: any;
    payerId: any;
    changes: PlannedChange[];
    delta: number;
    costBefore: number;
    costAfter: number;
    reason: string;
    kind: string;
    admin: Admin;
    ownerName: string;
  },
) {
  const { changes, delta } = args;
  const toFilter = (c: PlannedChange) => ({ _id: new mongoose.Types.ObjectId(c.reportId), campaignId: args.campaign._id, status: c.fromStoredStatus });
  const toSet = (c: PlannedChange) => ({ $set: { status: c.to, charged: c.toCharged, chargedAmount: c.toChargedAmount } });

  if (session) {
    if (changes.length) {
      const res = await CampaignReport.bulkWrite(
        changes.map((c) => ({ updateOne: { filter: toFilter(c), update: toSet(c) } })),
        { session, ordered: true },
      );
      if (res.matchedCount !== changes.length) {
        throw new CorrectionError(`${changes.length - res.matchedCount} recipient record(s) changed since the review. Nothing was saved; review again.`, 409);
      }
    }
  } else {
    const done: PlannedChange[] = [];
    for (const c of changes) {
      const r = await CampaignReport.updateOne(toFilter(c), toSet(c));
      if (r.matchedCount !== 1) {
        // Put back exactly what this run changed, then stop.
        for (const d of done) {
          await CampaignReport.updateOne(
            { _id: new mongoose.Types.ObjectId(d.reportId), status: d.to },
            { $set: { status: d.fromStoredStatus, charged: d.fromCharged, chargedAmount: d.fromChargedAmount } },
          ).catch(() => {});
        }
        throw new CorrectionError("A recipient record changed since the review. Nothing was saved; review again.", 409);
      }
      done.push(c);
    }
  }

  let balanceBefore: number | null = null;
  let balanceAfter: number | null = null;
  let transactionId: any = null;
  if (delta !== 0) {
    const updated: any = await User.findOneAndUpdate(
      { _id: args.payerId },
      { $inc: { balance: -delta } },
      { session: session || undefined, returnDocument: "after", projection: { balance: 1 } },
    ).lean();
    if (!updated) throw new CorrectionError("Wallet account not found", 404);
    balanceAfter = round2(updated.balance || 0);
    balanceBefore = round2(balanceAfter + delta);
    const direction = delta > 0 ? "debit" : "credit";
    const [tx] = await Transaction.create(
      [
        {
          userId: args.payerId,
          type: "campaign_adjustment",
          amount: round2(Math.abs(delta)),
          description: `Campaign adjustment (${direction === "debit" ? "additional charge" : "credit"}): ${args.campaign.name}`,
          status: "success",
          createdAt: new Date(),
          metadata: {
            source: "campaign_management",
            direction,
            adjustmentId: String(args.adjustmentId),
            adjustmentKind: args.kind,
            campaignId: String(args.campaign._id),
            campaignName: args.campaign.name,
            templateName: args.campaign.templateName,
            relatedUserId: String(args.campaign.userId),
            relatedUserName: args.ownerName,
            originalCharge: args.costBefore,
            adjustmentAmount: round2(delta),
            revisedCost: args.costAfter,
            reason: args.reason,
            adminName: args.admin.name,
            recordsChanged: changes.length,
          },
        },
      ],
      { session: session || undefined },
    );
    transactionId = tx._id;
  }

  const cache = await refreshCampaignCaches(args.campaign._id, session);
  return { balanceBefore, balanceAfter, transactionId, cache };
}

async function runWrite(fn: (s: mongoose.ClientSession | null) => Promise<any>) {
  const conn = await connectDB();
  const session = await conn.startSession();
  try {
    let result: any;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return { result, atomic: true };
  } catch (e: any) {
    if (!isNoTransactionSupport(e)) throw e;
    return { result: await fn(null), atomic: false };
  } finally {
    await session.endSession().catch(() => {});
  }
}

async function claimKey(doc: any) {
  try {
    return await CampaignAdjustment.create(doc);
  } catch (e: any) {
    if (e?.code === 11000) {
      const existing: any = await CampaignAdjustment.findOne({ idempotencyKey: doc.idempotencyKey }).lean();
      throw new CorrectionError(
        existing?.status === "applied" ? "This correction was already saved." : "This submit is already being processed.",
        409,
      );
    }
    throw e;
  }
}

/** Apply a reviewed plan. `fingerprint` must equal the preview's, otherwise the admin must review again. */
export async function applyCorrection(
  campaignId: string,
  input: CorrectionInput & { fingerprint: string; idempotencyKey: string },
  admin: Admin,
) {
  const reason = String(input.reason || "").trim() || "Admin correction";
  if (!input.idempotencyKey || String(input.idempotencyKey).length < 8) throw new CorrectionError("Missing idempotency key");

  const preview = await previewCorrection(campaignId, input);
  if (!preview.canApply) throw new CorrectionError(preview.plan.errors[0] || preview.warnings[0] || "Nothing to apply");
  if (preview.fingerprint !== input.fingerprint) {
    throw new CorrectionError("The campaign's records changed since your review. Review the changes again.", 409);
  }
  const { campaign, payer } = await loadContext(campaignId);
  const owner: any = await User.findById(campaign.userId).select("name").lean();
  const busy = await CampaignAdjustment.exists({ campaignId: campaign._id, status: "pending", createdAt: { $gt: new Date(Date.now() - 10 * 60 * 1000) } });
  if (busy) throw new CorrectionError("Another correction for this campaign is being saved. Try again in a moment.", 409);

  const plan = preview.plan;
  const adj: any = await claimKey({
    idempotencyKey: String(input.idempotencyKey),
    campaignId: campaign._id,
    campaignName: campaign.name,
    userId: campaign.userId,
    payerId: payer._id,
    adminId: admin.id,
    adminName: admin.name,
    kind: input.mode,
    reason,
    reconciliationRef: String(input.reconciliationRef || "").trim(),
    fingerprint: preview.fingerprint,
    before: plan.before,
    after: plan.after,
    costBefore: plan.costBefore,
    costAfter: plan.costAfter,
    delta: plan.delta,
    changes: plan.changes,
    status: "pending",
  });

  try {
    const { result, atomic } = await runWrite((s) =>
      writeChanges(s, {
        adjustmentId: adj._id, campaign, payerId: payer._id, changes: plan.changes, delta: plan.delta,
        costBefore: plan.costBefore, costAfter: plan.costAfter, reason, kind: input.mode, admin, ownerName: owner?.name || "",
      }),
    );
    await CampaignAdjustment.updateOne(
      { _id: adj._id },
      { $set: { status: "applied", atomic, transactionId: result.transactionId, balanceBefore: result.balanceBefore, balanceAfter: result.balanceAfter } },
    );
    await clearUserCaches([payer._id, campaign.userId]);
    // The lists show saved numbers: count this campaign again now
    await refreshCampaignStats([String(campaign._id)]).catch((e) => console.error("[campaign-management] stats:", e?.message));
    return { adjustmentId: String(adj._id), transactionId: result.transactionId ? String(result.transactionId) : null, atomic, plan, balanceAfter: result.balanceAfter };
  } catch (e: any) {
    await CampaignAdjustment.updateOne({ _id: adj._id }, { $set: { status: "failed", error: String(e?.message || e) } }).catch(() => {});
    throw e;
  }
}

/** Undo an applied adjustment by replaying its backup in reverse, as a new traceable adjustment. */
export async function rollbackAdjustment(adjustmentId: string, reasonIn: string, idempotencyKey: string, admin: Admin) {
  await connectDB();
  const reason = String(reasonIn || "").trim() || "Admin rollback";
  if (!mongoose.isValidObjectId(adjustmentId)) throw new CorrectionError("Invalid adjustment id");
  const orig: any = await CampaignAdjustment.findById(adjustmentId).lean();
  if (!orig) throw new CorrectionError("Adjustment not found", 404);
  if (orig.kind === "rollback") throw new CorrectionError("A rollback can't be rolled back; make a new correction instead.");
  if (orig.status !== "applied" || orig.rolledBackBy) throw new CorrectionError("Only an applied adjustment that hasn't been rolled back can be rolled back.");

  const { campaign, payer } = await loadContext(String(orig.campaignId));
  if (LOCKED_STATUSES.includes(campaign.status)) throw new CorrectionError(`This campaign is ${campaign.status}. Wait until it stops.`);
  if (String(payer._id) !== String(orig.payerId)) throw new CorrectionError("The paying wallet changed since this adjustment; roll back manually.");
  const owner: any = await User.findById(campaign.userId).select("name").lean();

  const changes = reverseChanges(
    (orig.changes || []).map((c: any) => ({ ...c, reportId: String(c.reportId) })),
  );
  const delta = round2(changes.reduce((s, c) => s + c.toChargedAmount - c.fromChargedAmount, 0));
  const reports = await loadReports(String(orig.campaignId));
  const before = countReports(reports);
  const costBefore = round2(reports.reduce((s, r) => s + (Number(r.chargedAmount) || 0), 0));
  const after = { ...before };
  for (const c of changes) { after[c.from]--; after[c.to]++; }

  const adj: any = await claimKey({
    idempotencyKey: String(idempotencyKey),
    campaignId: campaign._id,
    campaignName: campaign.name,
    userId: campaign.userId,
    payerId: payer._id,
    adminId: admin.id,
    adminName: admin.name,
    kind: "rollback",
    reason,
    rollbackOf: orig._id,
    before,
    after,
    costBefore,
    costAfter: round2(costBefore + delta),
    delta,
    changes,
    status: "pending",
  });
  try {
    const { result, atomic } = await runWrite((s) =>
      writeChanges(s, {
        adjustmentId: adj._id, campaign, payerId: payer._id, changes, delta, costBefore, costAfter: round2(costBefore + delta),
        reason: `Rollback: ${reason}`, kind: "rollback", admin, ownerName: owner?.name || "",
      }),
    );
    await CampaignAdjustment.updateOne(
      { _id: adj._id },
      { $set: { status: "applied", atomic, transactionId: result.transactionId, balanceBefore: result.balanceBefore, balanceAfter: result.balanceAfter } },
    );
    await CampaignAdjustment.updateOne({ _id: orig._id }, { $set: { status: "rolled_back", rolledBackBy: adj._id } });
    await clearUserCaches([payer._id, campaign.userId]);
    // The lists show saved numbers: count this campaign again now
    await refreshCampaignStats([String(campaign._id)]).catch((e) => console.error("[campaign-management] stats:", e?.message));
    return { adjustmentId: String(adj._id), transactionId: result.transactionId ? String(result.transactionId) : null, atomic, delta };
  } catch (e: any) {
    await CampaignAdjustment.updateOne({ _id: adj._id }, { $set: { status: "failed", error: String(e?.message || e) } }).catch(() => {});
    throw e;
  }
}
