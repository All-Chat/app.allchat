import mongoose, { Schema, Model } from "mongoose";

/** A connected Facebook Page or Instagram professional account. */
export interface IMetaSocialAccount {
  userId: string;
  platform: "facebook" | "instagram";
  accountId: string; // Page id or IG user id
  pageId: string; // the Facebook Page (for IG: the Page it is linked to; its own id when connected without Facebook)
  /** Set when this Instagram account was connected on its own, without a Facebook Page: the id of that login at Meta. */
  igLoginId?: string | null;
  name: string;
  username?: string;
  picture?: string;
  category?: string;
  followers?: number;
  mediaCount?: number;
  accessToken: string; // encrypted Page token (IG uses its Page's token, or its own login's)
  tasks: string[];
  webhookSubscribed: boolean;
  enabled: boolean;
  status: "ACTIVE" | "ERROR";
  lastError?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const MetaSocialAccountSchema = new Schema<IMetaSocialAccount>(
  {
    userId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["facebook", "instagram"], required: true },
    accountId: { type: String, required: true, index: true },
    pageId: { type: String, required: true, index: true },
    igLoginId: { type: String, default: null, index: true },
    name: { type: String, default: "" },
    username: { type: String, default: "" },
    picture: { type: String, default: "" },
    category: { type: String, default: "" },
    followers: { type: Number, default: 0 },
    mediaCount: { type: Number, default: 0 },
    accessToken: { type: String, required: true },
    tasks: { type: [String], default: [] },
    webhookSubscribed: { type: Boolean, default: false },
    enabled: { type: Boolean, default: true },
    status: { type: String, enum: ["ACTIVE", "ERROR"], default: "ACTIVE" },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

MetaSocialAccountSchema.index({ userId: 1, platform: 1, accountId: 1 }, { unique: true });

const MetaSocialAccount: Model<IMetaSocialAccount> =
  (mongoose.models.MetaSocialAccount as Model<IMetaSocialAccount>) ||
  mongoose.model<IMetaSocialAccount>("MetaSocialAccount", MetaSocialAccountSchema);

export default MetaSocialAccount;
