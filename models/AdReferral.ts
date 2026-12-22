import mongoose from "mongoose";

/** One WhatsApp chat started from a Facebook / Instagram ad (Meta sends this with the first message). */
const AdReferralSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    name: { type: String, default: "" },
    messageId: { type: String, required: true, unique: true },
    firstText: { type: String, default: "" },
    sourceType: { type: String, default: "ad" }, // "ad" or "post"
    sourceId: { type: String, default: "" }, // Meta ad ID (or post ID)
    sourceUrl: { type: String, default: "" },
    headline: { type: String, default: "" },
    body: { type: String, default: "" },
    ctwaClid: { type: String, default: "" },
    clickedAt: { type: Date, required: true },
  },
  { timestamps: true },
);
AdReferralSchema.index({ phoneNumberId: 1, clickedAt: -1 });
AdReferralSchema.index({ phoneNumberId: 1, phone: 1, clickedAt: -1 });

export default mongoose.models.AdReferral || mongoose.model("AdReferral", AdReferralSchema);
