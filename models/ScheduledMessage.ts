import mongoose from "mongoose";

/** A live chat message that goes out later (lib/scheduled-messages.ts). */
const ScheduledMessageSchema = new mongoose.Schema(
  {
    /** The account that owns the WhatsApp number; the message is saved under it */
    userId: { type: String, required: true, index: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    text: { type: String, required: true },
    sendAt: { type: Date, required: true },
    status: { type: String, enum: ["pending", "sending", "sent", "failed", "cancelled"], default: "pending" },
    error: { type: String, default: "" },
    startedAt: { type: Date, default: null },
    createdBy: { type: String, default: "" },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true },
);
ScheduledMessageSchema.index({ status: 1, sendAt: 1 });
ScheduledMessageSchema.index({ phoneNumberId: 1, phone: 1, status: 1 });

export default mongoose.models.ScheduledMessage || mongoose.model("ScheduledMessage", ScheduledMessageSchema);
