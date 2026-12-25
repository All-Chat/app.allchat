import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** Per-chat switches (app/api/chat/state). aiPaused stops the AI Agent on one chat while a person handles it. */
const ChatSettingSchema = new mongoose.Schema(
  {
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    aiPaused: { type: Boolean, default: false },
    pausedByName: { type: String, default: "" },
    pausedAt: { type: Date, default: null },
    /** Done since then; a newer message from the customer makes it open again (lib/chat-state.ts) */
    doneAt: { type: Date, default: null },
    doneByName: { type: String, default: "" },
    /** Pinned to the top of the list */
    pinnedAt: { type: Date, default: null },
    /** Blocked at WhatsApp */
    blockedAt: { type: Date, default: null },
    blockedByName: { type: String, default: "" },
  },
  { timestamps: true },
);
ChatSettingSchema.index({ phoneNumberId: 1, phone: 1 }, { unique: true });
dropOldModel("ChatSetting", ChatSettingSchema);

export default mongoose.models.ChatSetting || mongoose.model("ChatSetting", ChatSettingSchema);
