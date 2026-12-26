import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** Auto-pay of one plan: a Razorpay subscription (lib/autopay.ts). An account has at most one that is on. */
const AutoPaySchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    subId: { type: String, required: true, unique: true },
    /** created = waiting for the customer; on; problem = a payment failed for good; off */
    status: { type: String, enum: ["created", "on", "problem", "off"], default: "created" },
    trial: { type: Boolean, default: false },
    /** The plan as it was when they agreed, for how many months, and what is taken each time (price + GST = total) */
    def: { type: Object, required: true },
    months: { type: Number, required: true },
    price: { type: Number, required: true },
    gst: { type: Number, required: true },
    gstPercent: { type: Number, required: true },
    total: { type: Number, required: true },
    /** The coupon, and what it takes off every later payment (already taken off in price) */
    coupon: { type: Object, default: null },
    discount: { type: Number, default: 0 },
    buyer: { type: Object, required: true },
    /** What is paid at once when it is turned on; empty for a trial: { amount, gst, total, price, value, credit, creditFrom, extraDays, discount } */
    first: { type: Object, default: null },
    /** When the next payment is taken */
    nextAt: { type: Date, required: true },
    /** Has to be stopped at Razorpay; tried again until it worked */
    stopWanted: { type: Boolean, default: false },
    nextCheckAt: { type: Date, default: null },
  },
  { timestamps: true },
);
AutoPaySchema.index({ nextCheckAt: 1 });
dropOldModel("AutoPay", AutoPaySchema);

export default mongoose.models.AutoPay || mongoose.model("AutoPay", AutoPaySchema);
