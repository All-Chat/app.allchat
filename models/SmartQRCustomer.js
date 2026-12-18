import mongoose from "mongoose";

// One person who scanned a Smart QR (identified per phone/browser).
const SmartQRCustomerSchema = new mongoose.Schema(
  {
    qr: { type: mongoose.Schema.Types.ObjectId, ref: "SmartQR", required: true, index: true },
    visitorId: { type: String, required: true },
    name: String,
    phone: String,
    extra: { type: Map, of: String, default: {} }, // answers to the shop's own questions
    detailsAt: Date, // when they filled in their details
    noNewCard: { type: Boolean, default: false }, // shop chose: no new stamp card for this person after their reward
    visits: { type: Number, default: 0 },
    stamps: { type: Number, default: 0 },
    totalStamps: { type: Number, default: 0 },
    rewardsRedeemed: { type: Number, default: 0 },
    firstVisit: Date,
    lastVisit: Date,
    lastStampAt: Date,
    // Bonus tasks: "approved" (stamp given), "pending" (waiting for staff), "rejected"
    tasksDone: [{ _id: false, taskId: String, status: String, at: Date }],
    // Gift won on the wheel for the current full card (cleared when the shop gives it)
    prize: { giftId: String, name: String, at: Date },
  },
  { timestamps: true }
);

SmartQRCustomerSchema.index({ qr: 1, visitorId: 1 }, { unique: true });

export default mongoose.models.SmartQRCustomer || mongoose.model("SmartQRCustomer", SmartQRCustomerSchema);
