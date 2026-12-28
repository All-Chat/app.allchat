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
    /** Carousel: the card the link is on, from 0 */
    card: { type: Number, default: null },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "Campaign", default: null },
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: "CampaignReport", default: null },
    clicks: { type: Number, default: 0 },
    firstClickAt: { type: Date, default: null },
    lastClickAt: { type: Date, default: null },
  },
  { timestamps: true },
);
TrackedLinkSchema.index({ campaignId: 1 });

// A dev server can hold the model from before `card` existed, and would drop it without a word
if (mongoose.models.TrackedLink && !mongoose.models.TrackedLink.schema.path("card")) mongoose.deleteModel("TrackedLink");

export default mongoose.models.TrackedLink || mongoose.model("TrackedLink", TrackedLinkSchema);
