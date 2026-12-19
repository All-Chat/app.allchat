import mongoose from "mongoose";

const ContactSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  phone: { type: String, required: true, index: true },
  name: { type: String, default: "Unknown" },
  tags: [{ type: String }],
  email: { type: String, default: "" },
  notes: { type: String, default: "" },
  // Values for the user's custom contact fields (see models/CustomField), keyed by field key.
  customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  source: { type: String, default: "" },
  updatedAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});

// This ensures one user can't have duplicate phone numbers
ContactSchema.index({ userId: 1, phone: 1 }, { unique: true });

// Rebuild a cached model from before custom fields were added (dev hot reload).
if (mongoose.models.Contact && !mongoose.models.Contact.schema.path("customFields")) {
  mongoose.deleteModel("Contact");
}

export default mongoose.models.Contact ||
  mongoose.model("Contact", ContactSchema);
