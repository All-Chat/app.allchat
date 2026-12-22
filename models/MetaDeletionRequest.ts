import mongoose, { Schema, Model } from "mongoose";

/** A Facebook "delete my data" or "remove app" request, kept so the person can check its status. */
export interface IMetaDeletionRequest {
  code: string; // confirmation code shown to the person
  kind: "deletion" | "deauthorize";
  fbUserId: string;
  ownerIds: string[];
  status: "received" | "completed" | "failed";
  counts: Record<string, number>;
  error?: string | null;
  completedAt?: Date | null;
  createdAt?: Date;
}

const MetaDeletionRequestSchema = new Schema<IMetaDeletionRequest>(
  {
    code: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["deletion", "deauthorize"], required: true },
    fbUserId: { type: String, required: true, index: true },
    ownerIds: { type: [String], default: [] },
    status: { type: String, enum: ["received", "completed", "failed"], default: "received" },
    counts: { type: Schema.Types.Mixed, default: {} },
    error: { type: String, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

const MetaDeletionRequest: Model<IMetaDeletionRequest> =
  (mongoose.models.MetaDeletionRequest as Model<IMetaDeletionRequest>) ||
  mongoose.model<IMetaDeletionRequest>("MetaDeletionRequest", MetaDeletionRequestSchema);

export default MetaDeletionRequest;
