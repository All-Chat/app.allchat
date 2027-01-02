import mongoose, { Schema, Model } from "mongoose";

export type SalesChannel = "whatsapp" | "messenger" | "instagram";

/** Sales of one WhatsApp number, Page or Instagram account are told to Meta, so its ads find more buyers. */
export interface ISalesTracking {
  team: string; // lib/account-key.ts
  channel: SalesChannel;
  sourceId: string; // WhatsApp phone number id, Page id or Instagram account id
  enabled: boolean;
  datasetId: string;
}

const SalesTrackingSchema = new Schema<ISalesTracking>(
  {
    team: { type: String, required: true },
    channel: { type: String, enum: ["whatsapp", "messenger", "instagram"], required: true },
    sourceId: { type: String, required: true },
    enabled: { type: Boolean, default: false },
    datasetId: { type: String, default: "" },
  },
  { timestamps: true }
);
SalesTrackingSchema.index({ team: 1, channel: 1, sourceId: 1 }, { unique: true });

const SalesTracking: Model<ISalesTracking> =
  (mongoose.models.SalesTracking as Model<ISalesTracking>) || mongoose.model<ISalesTracking>("SalesTracking", SalesTrackingSchema);

export default SalesTracking;
