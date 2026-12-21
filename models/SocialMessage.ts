import mongoose, { Schema, Model } from "mongoose";

export interface ISocialMessage {
  userId: string;
  conversationId: string;
  platform: "facebook" | "instagram";
  accountId: string;
  participantId: string;
  direction: "in" | "out";
  text: string;
  attachments: { type: string; url: string }[];
  mid?: string | null;
  status: "received" | "sent" | "failed";
  error?: string | null;
  sentBy?: string | null;
  sentByName?: string;
  timestamp: Date;
  createdAt?: Date;
}

const SocialMessageSchema = new Schema<ISocialMessage>(
  {
    userId: { type: String, required: true, index: true },
    conversationId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["facebook", "instagram"], required: true },
    accountId: { type: String, required: true },
    participantId: { type: String, required: true },
    direction: { type: String, enum: ["in", "out"], required: true },
    text: { type: String, default: "" },
    attachments: { type: [{ _id: false, type: { type: String }, url: String }], default: [] },
    mid: { type: String, default: null },
    status: { type: String, enum: ["received", "sent", "failed"], default: "received" },
    error: { type: String, default: null },
    sentBy: { type: String, default: null },
    sentByName: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

// Meta can deliver the same webhook more than once: one row per message id.
SocialMessageSchema.index({ mid: 1 }, { unique: true, partialFilterExpression: { mid: { $type: "string" } } });

const SocialMessage: Model<ISocialMessage> =
  (mongoose.models.SocialMessage as Model<ISocialMessage>) ||
  mongoose.model<ISocialMessage>("SocialMessage", SocialMessageSchema);

export default SocialMessage;
