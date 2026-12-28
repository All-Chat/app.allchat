import mongoose from "mongoose";

/** One call to the REST API, for Admin Panel → REST API → Report. What was sent is never saved, only how it went. */
const ApiCallSchema = new mongoose.Schema({
  keyId: { type: String, required: true },
  userId: { type: String, required: true },
  /** The customer the call was for, when it was not for the owner of the key itself */
  customerId: { type: String, default: "" },
  method: { type: String, required: true },
  path: { type: String, required: true },
  ok: { type: Boolean, required: true },
  status: { type: Number, required: true },
  error: { type: String, default: "" },
  /** WhatsApp's id of a message that was sent, to look up if it was delivered */
  messageId: { type: String, default: "" },
  ip: { type: String, default: "" },
  ms: { type: Number, default: 0 },
  at: { type: Date, default: Date.now },
}, { versionKey: false, collection: "apicalllog" });
ApiCallSchema.index({ keyId: 1, at: -1 });
ApiCallSchema.index({ userId: 1, at: -1 });
// shortcut: every call is kept, for "Lifetime" in the report. Keep only totals per day when this grows past some millions
ApiCallSchema.index({ at: -1 });

export default (mongoose.models.ApiCall as mongoose.Model<any>) || mongoose.model("ApiCall", ApiCallSchema); // eslint-disable-line @typescript-eslint/no-explicit-any
