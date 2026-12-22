/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";

/** Saved numbers of one campaign (_id = campaign id), so pages don't recount every person. */
const CampaignStatSchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId },
  counts: { type: Object, default: {} },
  docCount: { type: Number, default: 0 },
  charged: { type: Number, default: 0 },
  at: { type: Date, required: true },
});

export default (mongoose.models.CampaignStat as mongoose.Model<any>) || mongoose.model("CampaignStat", CampaignStatSchema);
