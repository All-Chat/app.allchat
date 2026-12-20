import mongoose from "mongoose";

/**
 * Events that aren't stored anywhere else (logins, embedded signup attempts, Google
 * connections, deletions, admin/reseller panel changes). Shown in Reseller Reports
 * together with history read from the other collections.
 */
const ActivityLogSchema = new mongoose.Schema(
  {
    /** The account the event is about */
    userId: { type: String, index: true },
    userName: { type: String, default: "" },
    /** Who did it, when different from userId (e.g. the reseller or the AllChat admin) */
    actorName: { type: String, default: "" },
    /** Top reseller this account belongs to (or its own id if it is a reseller); null for AllChat's own users */
    resellerId: { type: String, default: null, index: true },
    type: { type: String, required: true },
    status: { type: String, enum: ["success", "failed", "info"], default: "info" },
    message: { type: String, default: "" },
    meta: { type: Object, default: {} },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);
ActivityLogSchema.index({ resellerId: 1, createdAt: -1 });
// Keep a year of events
ActivityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 3600 });

export default mongoose.models.ActivityLog || mongoose.model("ActivityLog", ActivityLogSchema);
