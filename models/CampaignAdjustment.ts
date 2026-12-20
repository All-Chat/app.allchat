import mongoose from "mongoose";

/**
 * One admin correction to a campaign's statistics (Campaign Management).
 * It is the audit record, the backup of every recipient record it touched, and what rollback replays.
 */
const ChangeSchema = new mongoose.Schema(
  {
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: "CampaignReport", required: true },
    phone: { type: String, default: "" },
    from: { type: String, required: true },
    to: { type: String, required: true },
    fromStoredStatus: { type: String, default: "" },
    fromCharged: { type: Boolean, default: false },
    fromChargedAmount: { type: Number, default: 0 },
    toCharged: { type: Boolean, default: false },
    toChargedAmount: { type: Number, default: 0 },
    evidence: {
      type: { type: String, default: "" },
      detail: { type: String, default: "" },
    },
  },
  { _id: false },
);

const CountsSchema = new mongoose.Schema(
  {
    sent: Number, delivered: Number, read: Number, replied: Number,
    failed: Number, invalid: Number, pending: Number, duplicate: Number,
  },
  { _id: false },
);

const CampaignAdjustmentSchema = new mongoose.Schema(
  {
    /** Idempotency key: the same submit can never apply twice. */
    idempotencyKey: { type: String, required: true, unique: true },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "Campaign", required: true, index: true },
    campaignName: { type: String, default: "" },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    payerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    adminName: { type: String, default: "" },

    kind: { type: String, enum: ["reconcile", "targets", "rollback"], required: true },
    reason: { type: String, required: true },
    reconciliationRef: { type: String, default: "" },
    fingerprint: { type: String, default: "" },

    before: { type: CountsSchema, default: undefined },
    after: { type: CountsSchema, default: undefined },
    costBefore: { type: Number, default: 0 },
    costAfter: { type: Number, default: 0 },
    /** Positive = extra charge (debit), negative = credit back to the wallet. */
    delta: { type: Number, default: 0 },
    balanceBefore: { type: Number, default: null },
    balanceAfter: { type: Number, default: null },

    changes: { type: [ChangeSchema], default: [] },

    transactionId: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction", default: null },
    status: { type: String, enum: ["pending", "applied", "failed", "rolled_back"], default: "pending", index: true },
    error: { type: String, default: "" },
    atomic: { type: Boolean, default: false }, // applied inside a MongoDB transaction
    rollbackOf: { type: mongoose.Schema.Types.ObjectId, ref: "CampaignAdjustment", default: null },
    rolledBackBy: { type: mongoose.Schema.Types.ObjectId, ref: "CampaignAdjustment", default: null },
  },
  { timestamps: true, collection: "campaign_adjustments" },
);

CampaignAdjustmentSchema.index({ campaignId: 1, createdAt: -1 });
CampaignAdjustmentSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.CampaignAdjustment || mongoose.model("CampaignAdjustment", CampaignAdjustmentSchema);
