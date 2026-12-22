/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";

/**
 * A worker the AllChat admin created (Admin Panel → Workers), for one kind of work.
 * Campaign senders: workers/mainWorker.ts runs one sending loop for each, next to the shared one, so
 * campaigns of different users are sent side by side. No users = shared pool, for everyone.
 */
const SendWorkerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    /** Lower-case name, so two workers can't have the same name */
    nameKey: { type: String, required: true, unique: true },
    /** Kind of work: lib/work/categories.ts */
    category: { type: String, default: "campaign", index: true },
    /** Campaign workers only. Accounts it sends for; empty = everyone without their own worker. A main account's team members are included automatically. */
    userIds: { type: [String], default: [], index: true },
    /** Updated every few seconds while its loop runs */
    lastSeenAt: { type: Date, default: null },
    currentCampaign: { type: String, default: "" },
  },
  { timestamps: true },
);

export default (mongoose.models.SendWorker as mongoose.Model<any>) || mongoose.model("SendWorker", SendWorkerSchema);
