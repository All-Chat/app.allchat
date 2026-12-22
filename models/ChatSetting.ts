import mongoose from "mongoose";

/** Per-chat switches. aiPaused stops the AI Agent on one chat while a person handles it. */
const ChatSettingSchema = new mongoose.Schema(
  {
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    aiPaused: { type: Boolean, default: false },
    pausedByName: { type: String, default: "" },
    pausedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
ChatSettingSchema.index({ phoneNumberId: 1, phone: 1 }, { unique: true });

export default mongoose.models.ChatSetting || mongoose.model("ChatSetting", ChatSettingSchema);
