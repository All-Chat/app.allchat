import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** One filled-in WhatsApp onboarding form (lib/onboarding.ts). */
const OnboardingRequestSchema = new mongoose.Schema(
  {
    answers: { type: Object, required: true },
    /** The papers, kept in storage/onboarding (lib/onboarding-files.ts) */
    files: { type: [{ _id: false, key: String, file: String, name: String, mime: String }], default: [] },
    /** The website it was filled in on: ours or a reseller's */
    host: { type: String, default: "" },
    /** Against too many forms from one visitor */
    ip: { type: String, default: "" },
    done: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);
OnboardingRequestSchema.index({ createdAt: -1 });
OnboardingRequestSchema.index({ ip: 1, createdAt: -1 });
dropOldModel("OnboardingRequest", OnboardingRequestSchema);

export default mongoose.models.OnboardingRequest || mongoose.model("OnboardingRequest", OnboardingRequestSchema);
