import mongoose from "mongoose";

/** One person's own link in one message, so a click tells us who clicked. */
const TrackedLinkSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true },
    target: { type: String, required: true },
    phone: { type: String, required: true },
    phoneNumberId: { type: String, default: "" },
    templateName: { type: String, default: "" },
    label: { type: String, default: "" },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "Campaign", default: null },
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: "CampaignReport", default: null },
    clicks: { type: Number, default: 0 },
    firstClickAt: { type: Date, default: null },
    lastClickAt: { type: Date, default: null },
  },
  { timestamps: true },
);
TrackedLinkSchema.index({ campaignId: 1 });

export default mongoose.models.TrackedLink || mongoose.model("TrackedLink", TrackedLinkSchema);
