import mongoose, { Schema, Model } from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** A Messenger or Instagram DM thread between a connected account and one person. */
export interface ISocialConversation {
  userId: string;
  platform: "facebook" | "instagram";
  accountId: string; // Page id or IG account id
  participantId: string; // PSID / IGSID
  participantName: string;
  participantUsername?: string;
  participantPic?: string;
  lastMessage: string;
  lastDirection: "in" | "out";
  lastMessageAt: Date;
  lastInboundAt?: Date | null; // the 24 hour reply window starts here
  unread: number;
  status: "open" | "done";
  assignedTo?: string | null;
  aiPaused?: boolean;
  /** Where this person is in a workflow; `resume` = the step that waits until they write */
  flow?: { workflowId: string; stepId: string; resume?: string | null; at: Date } | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const SocialConversationSchema = new Schema<ISocialConversation>(
  {
    userId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["facebook", "instagram"], required: true },
    accountId: { type: String, required: true },
    participantId: { type: String, required: true },
    participantName: { type: String, default: "" },
    participantUsername: { type: String, default: "" },
    participantPic: { type: String, default: "" },
    lastMessage: { type: String, default: "" },
    lastDirection: { type: String, enum: ["in", "out"], default: "in" },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastInboundAt: { type: Date, default: null },
    unread: { type: Number, default: 0 },
    status: { type: String, enum: ["open", "done"], default: "open" },
    assignedTo: { type: String, default: null },
    aiPaused: { type: Boolean, default: false },
    flow: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

SocialConversationSchema.index({ userId: 1, accountId: 1, participantId: 1 }, { unique: true });

dropOldModel("SocialConversation", SocialConversationSchema);

const SocialConversation: Model<ISocialConversation> =
  (mongoose.models.SocialConversation as Model<ISocialConversation>) ||
  mongoose.model<ISocialConversation>("SocialConversation", SocialConversationSchema);

export default SocialConversation;
