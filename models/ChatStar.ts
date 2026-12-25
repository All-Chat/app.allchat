import mongoose from "mongoose";

/** Starred messages of Live Chat. Only for the own team: kept apart from the message, because two accounts can share a number. */
const ChatStarSchema = new mongoose.Schema({
  tenantId: { type: String, required: true },
  number: { type: String, required: true },
  phone: { type: String, required: true }, // digits only
  /** WhatsApp's id of the message, or ours when it has none */
  key: { type: String, required: true },
  byName: { type: String, default: "" },
  at: { type: Date, default: Date.now },
});
ChatStarSchema.index({ tenantId: 1, key: 1 }, { unique: true });
ChatStarSchema.index({ tenantId: 1, number: 1, at: -1 });

export default mongoose.models.ChatStar || mongoose.model("ChatStar", ChatStarSchema);
