import mongoose from "mongoose";

/** Private team notes on a WhatsApp chat. Never sent to the customer. */
const ChatNoteSchema = new mongoose.Schema(
  {
    tenantId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorName: { type: String, default: "" },
  },
  { timestamps: true },
);
ChatNoteSchema.index({ tenantId: 1, phone: 1, createdAt: 1 });

export default mongoose.models.ChatNote || mongoose.model("ChatNote", ChatNoteSchema);
