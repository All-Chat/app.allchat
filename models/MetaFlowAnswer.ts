import mongoose from "mongoose";

/** One finished flow of one customer */
const MetaFlowAnswerSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    flowId: { type: String, required: true },
    phone: { type: String, required: true },
    /** The WhatsApp message with the answers: Meta can deliver it twice */
    messageId: { type: String, required: true, unique: true },
    answers: { type: [{ _id: false, q: String, a: String }], default: [] },
  },
  { timestamps: true },
);
MetaFlowAnswerSchema.index({ userId: 1, flowId: 1, createdAt: -1 });

export default mongoose.models.MetaFlowAnswer || mongoose.model("MetaFlowAnswer", MetaFlowAnswerSchema);
