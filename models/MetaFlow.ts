import mongoose from "mongoose";

/** A WhatsApp Flow made in AllChat (lib/meta-flows.ts). Meta keeps the flow itself; here are its screens, to change it and to read the answers. */
const MetaFlowSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    wabaId: { type: String, required: true },
    flowId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    screens: { type: [mongoose.Schema.Types.Mixed], default: [] },
    /** Sent when the customer has finished */
    thanks: { type: String, default: "" },
  },
  { timestamps: true },
);
MetaFlowSchema.index({ userId: 1, wabaId: 1 });

export default mongoose.models.MetaFlow || mongoose.model("MetaFlow", MetaFlowSchema);
