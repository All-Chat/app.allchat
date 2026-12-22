/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";

/**
 * A sent / delivered / read / failed update from WhatsApp, waiting for the delivery worker.
 * The webhook only stores it, so a big campaign never slows the website down.
 */
const StatusUpdateSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  wamid: { type: String, required: true },
  status: { type: String, required: true },
  phone: { type: String, default: "" },
  at: { type: Date, required: true },
  metaErrors: { type: Array, default: undefined },
  takenBy: { type: String, default: null },
  takenAt: { type: Date, default: null },
  tries: { type: Number, default: 0 },
  notBefore: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});
StatusUpdateSchema.index({ notBefore: 1 });
StatusUpdateSchema.index({ takenBy: 1 }, { sparse: true });
StatusUpdateSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3 * 24 * 3600 });

export default (mongoose.models.StatusUpdate as mongoose.Model<any>) || mongoose.model("StatusUpdate", StatusUpdateSchema);
