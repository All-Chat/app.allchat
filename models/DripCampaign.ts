import mongoose from "mongoose";

// ==========================================
// DRIP CAMPAIGN
// A sequence of messages sent to each enrolled contact over time.
// Each contact's progress lives in DripEnrollment.
// ==========================================

const DripStepSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    type: { type: String, enum: ["template", "text"], default: "template" },

    // Wait before this step (step 1: after the campaign starts; later steps: after the previous step)
    delayValue: { type: Number, default: 0 },
    delayUnit: { type: String, enum: ["minutes", "hours", "days"], default: "days" },
    sendTime: { type: String, default: "" }, // "HH:mm" (India time), only used with "days"

    // Template step
    templateName: { type: String, default: "" },
    templateCategory: { type: String, default: "MARKETING" },
    languageCode: { type: String, default: "en" },
    headerFormat: { type: String, default: "" }, // IMAGE | VIDEO | DOCUMENT | TEXT | ""
    mediaUrl: { type: String, default: "" },
    variables: { type: [String], default: [] }, // supports {{name}} and {{phone}}
    bodyText: { type: String, default: "" }, // template body, for chat history
    buttons: { type: [String], default: [] }, // template button texts, for the "Filter by button reply" report

    // Free-text step (only delivered inside the 24h customer-service window)
    text: { type: String, default: "" },

    // Stats
    sentCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
  },
  { _id: false }
);

const DripCampaignSchema = new mongoose.Schema({
  /** Legal confirmation the user ticked (who saw what, when, from where) */
  consent: { type: Object, default: null },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tenantId: { type: String, default: null, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

  name: { type: String, required: true, trim: true },
  senderPhoneId: { type: String, required: true }, // whatsappPhoneNumberId
  senderName: { type: String, default: "" },

  status: {
    type: String,
    enum: ["draft", "active", "paused", "stopped", "completed"],
    default: "draft",
    index: true,
  },

  steps: { type: [DripStepSchema], default: [] },

  // Audience (for reference)
  includeTags: { type: [String], default: [] },
  excludeTags: { type: [String], default: [] },
  uploadedFileName: { type: String, default: "" },
  fieldNames: { type: [String], default: [] }, // sheet columns stored per contact

  // Google Sheet audience: new rows are added as contacts on every fetch.
  // Each new contact starts at step 1 from the moment it is added.
  sheetSource: {
    url: { type: String, default: "" },
    phoneCol: { type: String, default: "" },
    nameCol: { type: String, default: "" },
    countryCode: { type: String, default: "91" },
    autoSync: { type: Boolean, default: false },
    intervalValue: { type: Number, default: 5 },
    intervalUnit: { type: String, enum: ["minutes", "hours"], default: "minutes" },
    lastSyncedAt: { type: Date, default: null },
    lastSyncStatus: { type: String, default: "" },
    lastAdded: { type: Number, default: 0 },
  },

  // Segment audience: when autoAdd is on, people who newly match the segments are
  // added every few minutes (lib/drip-segment.ts) and start at step 1.
  segmentSource: {
    segmentIds: { type: [String], default: [] },
    excludeSegmentIds: { type: [String], default: [] },
    /** For numbers without a country code */
    countryCode: { type: String, default: "91" },
    autoAdd: { type: Boolean, default: false },
    intervalMinutes: { type: Number, default: 10 },
    lastSyncedAt: { type: Date, default: null },
    lastSyncStatus: { type: String, default: "" },
    lastAdded: { type: Number, default: 0 },
  },

  totalContacts: { type: Number, default: 0 },
  optedOutCount: { type: Number, default: 0 },

  sheetUrl: { type: String, default: "" }, // tab in the user's combined "All Reports" Google Sheet
  standaloneSheetUrl: { type: String, default: "" }, // separate Google Sheet for this campaign

  startAt: { type: Date, default: Date.now },
  lastError: { type: String, default: "" },
  completedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

// Rebuild only if a cached model is from an older version of this file (dev hot
// reload), which would reject new fields/statuses like "draft".
// Never rebuild unconditionally: the app routes and instrumentation.ts each load
// this file. Deleting the model before the DB has connected leaves the other
// copy's collection off the connection, and every query on it then fails with
// "dripcampaigns.findOne() buffering timed out".
const cachedDripCampaign = mongoose.models.DripCampaign;
if (
  cachedDripCampaign &&
  (!(cachedDripCampaign.schema.path("status") as any)?.enumValues?.includes("draft") ||
    !cachedDripCampaign.schema.path("sheetSource.autoSync") ||
    !cachedDripCampaign.schema.path("consent") ||
    !cachedDripCampaign.schema.path("segmentSource.countryCode"))
) {
  mongoose.deleteModel("DripCampaign");
}
export default mongoose.models.DripCampaign || mongoose.model("DripCampaign", DripCampaignSchema);
