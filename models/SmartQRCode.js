import mongoose from "mongoose";

// One-time stamp codes. Staff press "Get code"; the customer types it; it works once.
const SmartQRCodeSchema = new mongoose.Schema({
  qr: { type: mongoose.Schema.Types.ObjectId, ref: "SmartQR", required: true },
  code: { type: String, required: true },
  createdBy: String,
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  usedBy: { type: mongoose.Schema.Types.ObjectId, ref: "SmartQRCustomer" },
  cancelledAt: { type: Date, default: null }, // staff cancelled it before anyone used it
});

SmartQRCodeSchema.index({ qr: 1, code: 1, usedAt: 1 });
SmartQRCodeSchema.index({ qr: 1, createdAt: -1 });
// Old codes clean themselves up a day after they expire.
SmartQRCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.models.SmartQRCode || mongoose.model("SmartQRCode", SmartQRCodeSchema);
