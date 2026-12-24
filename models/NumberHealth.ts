import mongoose from "mongoose";

/** What Meta said last time about a WhatsApp number (its id) or an account's templates ("waba:<id>"), to notice a change. */
const NumberHealthSchema = new mongoose.Schema({
  _id: { type: String },
  quality: { type: String, default: "" },
  status: { type: String, default: "" },
  /** Templates that can't be sent now: "name|language|STATUS" */
  badTemplates: { type: [String], default: [] },
  at: { type: Date, default: Date.now },
});

export default mongoose.models.NumberHealth || mongoose.model("NumberHealth", NumberHealthSchema);
