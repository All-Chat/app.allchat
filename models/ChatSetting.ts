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
    /** Someone answered in the WhatsApp Business app (lib/phone-app.ts) */
    phoneReplyAt: { type: Date, default: null },
    /** Done since then; a newer message from the customer makes it open again (lib/chat-state.ts) */
    doneAt: { type: Date, default: null },
    doneByName: { type: String, default: "" },
    /** Pinned to the top of the list */
    pinnedAt: { type: Date, default: null },
    /** Messages of the customer nobody in the team has opened yet */
    unread: { type: Number, default: 0 },
    /** The newest message of the customer (for the sound and pop-up, app/api/live) */
    lastInAt: { type: Date, default: null },
    /** When the away message was sent last */
    awayAt: { type: Date, default: null },
    /** "Remind me later": comes back then as open and unread (lib/chat-jobs.ts) */
    snoozeUntil: { type: Date, default: null },
    snoozeBy: { type: String, default: "" },
    snoozeNote: { type: String, default: "" },
    /** Blocked at WhatsApp */
    blockedAt: { type: Date, default: null },
    blockedByName: { type: String, default: "" },
  },
  { timestamps: true },
);
ChatSettingSchema.index({ phoneNumberId: 1, phone: 1 }, { unique: true });
ChatSettingSchema.index({ phoneNumberId: 1, unread: 1 });
ChatSettingSchema.index({ snoozeUntil: 1 }, { partialFilterExpression: { snoozeUntil: { $type: "date" } } });
dropOldModel("ChatSetting", ChatSettingSchema);

export default mongoose.models.ChatSetting || mongoose.model("ChatSetting", ChatSettingSchema);
