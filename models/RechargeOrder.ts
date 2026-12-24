import mongoose from "mongoose";

/** One "Add balance" payment in Settings → Billing (lib/recharge.ts). */
const RechargeOrderSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    orderId: { type: String, required: true, unique: true },
    /** Added to the wallet, in rupees */
    amount: { type: Number, required: true },
    gst: { type: Number, default: 0 },
    /** What the customer pays: amount + gst */
    total: { type: Number, required: true },
    status: { type: String, enum: ["created", "paid", "closed"], default: "created" },
    paymentId: { type: String, default: "" },
    paidAt: { type: Date, default: null },
    /** When to ask Razorpay again, for payments whose answer never reached us */
    nextCheckAt: { type: Date, default: null },
  },
  { timestamps: true },
);
RechargeOrderSchema.index({ status: 1, nextCheckAt: 1 });

export default mongoose.models.RechargeOrder || mongoose.model("RechargeOrder", RechargeOrderSchema);
