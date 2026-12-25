import mongoose from "mongoose";

/** A PDF or website an AI Agent learned from (lib/agent-sources.ts). Only the text is kept. */
const AgentSourceSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: "Agent", required: true, index: true },
    kind: { type: String, enum: ["pdf", "web"], required: true },
    name: { type: String, required: true, maxlength: 200 },
    url: { type: String, default: "" },
    pages: { type: Number, default: 1 },
    text: { type: String, required: true },
    /** There was more text than an agent may learn */
    cut: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default mongoose.models.AgentSource || mongoose.model("AgentSource", AgentSourceSchema);
