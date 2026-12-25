import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** A campaign that is sent again and again by itself (lib/repeat-campaigns.ts). */
const RepeatCampaignSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    /** The campaign that is copied each time */
    campaignId: { type: String, required: true },
    name: { type: String, required: true },
    every: { type: String, enum: ["day", "week", "month"], required: true },
    /** Day of the month at the start: a 31st becomes the 30th in short months, and the 31st again after that */
    day: { type: Number, default: 1 },
    nextAt: { type: Date, required: true },
    endAt: { type: Date, default: null },
    on: { type: Boolean, default: true },
    times: { type: Number, default: 0 },
    lastAt: { type: Date, default: null },
    note: { type: String, default: "" },
  },
  { timestamps: true },
);
RepeatCampaignSchema.index({ on: 1, nextAt: 1 });
dropOldModel("RepeatCampaign", RepeatCampaignSchema);

export default mongoose.models.RepeatCampaign || mongoose.model("RepeatCampaign", RepeatCampaignSchema);
