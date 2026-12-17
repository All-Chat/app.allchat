import mongoose from "mongoose";

// One contact's progress through a drip campaign.
const DripEnrollmentSchema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "DripCampaign", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },

  phone: { type: String, required: true },
  name: { type: String, default: "" },
  fields: { type: Object, default: {} }, // extra columns from the uploaded sheet, used by {{col:Column}}

  currentStep: { type: Number, default: 0 }, // index of the NEXT step to send
  nextRunAt: { type: Date, default: Date.now },
  status: {
    type: String,
    enum: ["active", "completed", "stopped"],
    default: "active",
  },
  stopReason: { type: String, default: "" },

  history: [
    {
      _id: false,
      stepIndex: Number,
      status: { type: String, enum: ["sent", "failed", "skipped"] },
      wamid: { type: String, default: null },
      error: { type: String, default: "" },
      at: { type: Date, default: Date.now },
    },
  ],

  lockedAt: { type: Date, default: null },
  lastError: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
});

DripEnrollmentSchema.index({ status: 1, nextRunAt: 1 });
DripEnrollmentSchema.index({ campaignId: 1, phone: 1 }, { unique: true });

// Rebuild only if a cached model is from an older version of this file.
// Never rebuild unconditionally (see DripCampaign.ts): it leaves the other
// loaded copy stuck with "buffering timed out".
if (mongoose.models.DripEnrollment && !mongoose.models.DripEnrollment.schema.path("fields")) {
  mongoose.deleteModel("DripEnrollment");
}
export default mongoose.models.DripEnrollment || mongoose.model("DripEnrollment", DripEnrollmentSchema);
