import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** One customer who used a coupon. The _id makes a second use impossible when the coupon is for one time. */
const CouponUseSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    couponId: { type: String, required: true, index: true },
    code: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    /** The Razorpay order or auto-pay */
    ref: { type: String, required: true },
    /** "balance" or the name of the plan */
    what: { type: String, default: "" },
    /** Rupees saved so far, before GST. 0 = agreed to auto-pay, nothing paid yet */
    saved: { type: Number, default: 0 },
    /** Payments already counted in `saved` */
    payments: { type: [String], default: [] },
  },
  { timestamps: true },
);
dropOldModel("CouponUse", CouponUseSchema);

export default mongoose.models.CouponUse || mongoose.model("CouponUse", CouponUseSchema);
