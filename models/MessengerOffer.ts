import mongoose, { Schema, Model } from "mongoose";

/** One offer sent in Messenger to everybody who asked for offers. Meta charges the customer's own ad account. */
export interface IMessengerOffer {
  _id: mongoose.Types.ObjectId;
  userId: string;
  createdByName: string;
  pageId: string;
  adAccountId: string;
  campaignId: string;
  title: string;
  text: string;
  imageUrl: string;
  buttonText: string;
  url: string;
  budget: number;
  currency: string;
  total: number;
  sent: number;
  /** Meta refused for this person only (had one in the last 12 hours, unsubscribed, another country …) */
  skipped: number;
  /** Subscription tokens that were already tried: nobody gets it twice, also after a restart */
  tried: string[];
  status: "sending" | "done" | "stopped";
  note: string;
  createdAt: Date;
}

const MessengerOfferSchema = new Schema<IMessengerOffer>(
  {
    userId: { type: String, required: true },
    createdByName: { type: String, default: "" },
    pageId: { type: String, required: true },
    adAccountId: { type: String, required: true },
    campaignId: { type: String, required: true },
    title: { type: String, required: true },
    text: { type: String, default: "" },
    imageUrl: { type: String, default: "" },
    buttonText: { type: String, required: true },
    url: { type: String, required: true },
    budget: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    total: { type: Number, default: 0 },
    sent: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    tried: { type: [String], default: [], select: false },
    status: { type: String, enum: ["sending", "done", "stopped"], default: "sending" },
    note: { type: String, default: "" },
  },
  { timestamps: true }
);
MessengerOfferSchema.index({ userId: 1, createdAt: -1 });

const MessengerOffer: Model<IMessengerOffer> =
  (mongoose.models.MessengerOffer as Model<IMessengerOffer>) || mongoose.model<IMessengerOffer>("MessengerOffer", MessengerOfferSchema);

export default MessengerOffer;
