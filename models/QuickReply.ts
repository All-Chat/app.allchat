import mongoose from "mongoose";

/** Saved answers for the WhatsApp live chat, shared by the whole team. */
const QuickReplySchema = new mongoose.Schema(
  {
    tenantId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 60 },
    text: { type: String, required: true, trim: true, maxlength: 4000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

export default mongoose.models.QuickReply || mongoose.model("QuickReply", QuickReplySchema);
