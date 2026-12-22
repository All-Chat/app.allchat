import mongoose from "mongoose";

const CampaignSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tenantId: { type: String, default: null, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
  
  name: { type: String, required: true },
  templateName: { type: String, required: true },
  templateCategory: { type: String, default: "MARKETING" },
  senderPhoneId: { type: String, default: null }, 
  
  variables: { type: [String], default: [] },
  mappedVariables: { type: [[String]], default: [] }, 
  /** Replace links in the message boxes with trackable ones (see lib/link-tracking.ts) */
  trackLinks: { type: Boolean, default: false },
  generateOtp: { type: Boolean, default: false },
  otpLength: { type: Number, default: 0 },

  phoneNumbers: { type: [String], required: true },
  names: { type: [String], default: [] },
  languageCode: { type: String, default: "en" },
  
  additionalFields: { type: [String], default: [] },
  additionalFieldsData: { type: [[String]], default: [] },
  
  mediaUrl: { type: String, default: null },
  mediaType: { type: String, default: null },
  templateHeaderFormat: { type: String, default: "" },
  
  status: {
    type: String,
    enum: ["saved", "scheduled", "running", "paused", "stopped", "completed", "failed"],
    default: "saved",
  },
  
  scheduledAt: { type: Date, default: null },
  /** Why a scheduled campaign did not start by itself */
  scheduleNote: { type: String, default: "" },
  totalMessages: { type: Number, default: 0 },
  sentCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  
  pricePerMessage: { type: Number, default: 0 },
  totalDeducted: { type: Number, default: 0 },
  liveStats: { type: Object, default: {} }, // ✅ Stores calculated stats
  
  sheetUrl: { type: String, default: null },
  standaloneSheetUrl: { type: String, default: null },
  reportSpreadsheetUrl: { type: String, default: null },
  reportSpreadsheetId: { type: String, default: null },

  createdAt: { type: Date, default: Date.now },
  /** The sender's consent / responsibility confirmation (who, when, from where) */
  consent: {
    confirmedAt: { type: Date, default: null },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    text: { type: String, default: "" },
    version: { type: String, default: "" },
  },
});

export default mongoose.models.Campaign || mongoose.model("Campaign", CampaignSchema);
