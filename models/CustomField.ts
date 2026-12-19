import mongoose from "mongoose";

// A custom contact field defined by a user (e.g. "City", "Budget").
// Values live on Contact.customFields[key].
const CustomFieldSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tenantId: { type: String, default: null, index: true },
  key: { type: String, required: true, trim: true }, // a-z0-9_ — used as {{field:key}}
  label: { type: String, required: true, trim: true, maxlength: 60 },
  type: { type: String, enum: ["text", "number", "date", "select"], default: "text" },
  options: { type: [String], default: [] }, // for "select"
  createdAt: { type: Date, default: Date.now },
});

CustomFieldSchema.index({ userId: 1, key: 1 }, { unique: true });

export default mongoose.models.CustomField || mongoose.model("CustomField", CustomFieldSchema);
