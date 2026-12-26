import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** A coupon code of AllChat, made in Admin Panel → Coupons (lib/coupons.ts) */
const CouponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    percent: { type: Number, required: true },
    /** The biggest discount in rupees; 0 = no limit */
    most: { type: Number, default: 0 },
    /** Which plans it works for, and if it works for adding balance */
    plans: { type: [String], default: [] },
    balance: { type: Boolean, default: false },
    /** true = also on every later auto-pay payment; false = only the first payment */
    every: { type: Boolean, default: false },
    /** Each customer can use it one time */
    once: { type: Boolean, default: true },
    /** How many times in all; 0 = no limit */
    maxUses: { type: Number, default: 0 },
    endsAt: { type: Date, default: null },
    on: { type: Boolean, default: true },
  },
  { timestamps: true },
);
dropOldModel("Coupon", CouponSchema);

export default mongoose.models.Coupon || mongoose.model("Coupon", CouponSchema);
