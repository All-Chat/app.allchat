import mongoose, { Schema, Model } from "mongoose";
import type { SalesChannel } from "./SalesTracking";

/** One sale or lead told to Meta. */
export interface ISalesEvent {
  _id: mongoose.Types.ObjectId;
  team: string;
  /** The same sale is never counted twice, e.g. "order:<id>" */
  key: string;
  channel: SalesChannel;
  sourceId: string;
  event: "Purchase" | "LeadSubmitted";
  /** Who it was, in the words of that channel: ad click id, or the person's id for this Page / Instagram account */
  person: string;
  name: string;
  value: number;
  currency: string;
  label: string;
  at: Date;
  status: "sending" | "sent" | "failed";
  error: string;
  createdAt: Date;
}

const SalesEventSchema = new Schema<ISalesEvent>(
  {
    team: { type: String, required: true },
    key: { type: String, required: true },
    channel: { type: String, enum: ["whatsapp", "messenger", "instagram"], required: true },
    sourceId: { type: String, required: true },
    event: { type: String, enum: ["Purchase", "LeadSubmitted"], required: true },
    person: { type: String, required: true },
    name: { type: String, default: "" },
    value: { type: Number, default: 0 },
    currency: { type: String, default: "INR" },
    label: { type: String, default: "" },
    at: { type: Date, required: true },
    status: { type: String, enum: ["sending", "sent", "failed"], default: "sending" },
    error: { type: String, default: "" },
  },
  { timestamps: true }
);
SalesEventSchema.index({ team: 1, key: 1 }, { unique: true });
SalesEventSchema.index({ team: 1, createdAt: -1 });

const SalesEvent: Model<ISalesEvent> = (mongoose.models.SalesEvent as Model<ISalesEvent>) || mongoose.model<ISalesEvent>("SalesEvent", SalesEventSchema);

export default SalesEvent;
