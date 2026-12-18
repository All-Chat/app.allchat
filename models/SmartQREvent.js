import mongoose from "mongoose";

// One row per thing that happened on a Smart QR page: scan, link tap, stamp, reward.
const SmartQREventSchema = new mongoose.Schema({
  qr: { type: mongoose.Schema.Types.ObjectId, ref: "SmartQR", required: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "SmartQRCustomer" },
  type: { type: String, enum: ["scan", "click", "stamp", "reward", "spin"], required: true },
  prize: String, // gift name for "spin" and "reward"
  linkId: String,
  device: String,
  firstVisit: Boolean,
  by: String, // "owner" | "staff"
  check: String, // how the stamp was verified: "location", "code" (changing), "otp" (one-time), "owner" or "none"
  distance: Number, // metres from the shop, when location was used
  at: { type: Date, default: Date.now },
});

SmartQREventSchema.index({ qr: 1, at: -1 });
SmartQREventSchema.index({ qr: 1, customer: 1, at: -1 });
SmartQREventSchema.index({ at: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 }); // keep 1 year

export default mongoose.models.SmartQREvent || mongoose.model("SmartQREvent", SmartQREventSchema);
