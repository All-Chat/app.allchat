import mongoose from "mongoose";

/** A template group at Meta. Meta has no list of an account's groups, so the ones made here are remembered. */
const TemplateGroupSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    wabaId: { type: String, required: true },
    groupId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    description: { type: String, default: "" },
    templates: { type: [{ _id: false, id: String, name: String, language: String }], default: [] },
  },
  { timestamps: true },
);
TemplateGroupSchema.index({ userId: 1, wabaId: 1 });

export default mongoose.models.TemplateGroup || mongoose.model("TemplateGroup", TemplateGroupSchema);
