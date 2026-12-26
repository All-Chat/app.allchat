import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** One payment in Settings → Billing, for balance or a plan (lib/recharge.ts), and its GST bill (lib/bills.ts). */
const RechargeOrderSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    orderId: { type: String, required: true, unique: true },
    /** "plan" = a yearly plan was bought; the wallet is not touched then */
    kind: { type: String, enum: ["balance", "plan"], default: "balance" },
    /** Only for a plan (lib/plans.ts): { id, name, def, value, credit, from, to, before, upgrade, endedAt } */
    plan: { type: Object, default: undefined },
    /** What is paid before GST, in rupees. The wallet or plan gets amount + discount. */
    amount: { type: Number, required: true },
    gst: { type: Number, default: 0 },
    gstPercent: { type: Number, default: 0 },
    /** What the customer pays: amount + gst */
    total: { type: Number, required: true },
    /** Taken off by a coupon, before GST, and the coupon as it was (lib/coupons.ts) */
    discount: { type: Number, default: 0 },
    coupon: { type: Object, default: undefined },
    status: { type: String, enum: ["created", "paid", "closed"], default: "created" },
    paymentId: { type: String, default: "" },
    paidAt: { type: Date, default: null },
    /** When to ask Razorpay again, for payments whose answer never reached us */
    nextCheckAt: { type: Date, default: null },

    /** Who the bill is for, as typed when paying */
    buyer: { type: { _id: false, name: String, gstin: String, state: String, address: String }, default: undefined },
    /** Set once when it is paid. Never changed later, also when the company details change. */
    billNo: { type: String, default: "" },
    seller: { type: { _id: false, name: String, gstin: String, address: String, email: String, phone: String, sac: String }, default: undefined },
    billLock: { type: Date, default: null },
  },
  { timestamps: true },
);
RechargeOrderSchema.index({ status: 1, nextCheckAt: 1 });
RechargeOrderSchema.index({ billNo: 1 }, { unique: true, partialFilterExpression: { billNo: { $gt: "" } } });
dropOldModel("RechargeOrder", RechargeOrderSchema);

export default mongoose.models.RechargeOrder || mongoose.model("RechargeOrder", RechargeOrderSchema);
