import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** AllChat's own company details for the bills of "Add balance". One row: "allchat". */
const BillingProfileSchema = new mongoose.Schema(
  {
    _id: { type: String },
    seller: {
      name: { type: String, default: "" },
      gstin: { type: String, default: "" },
      address: { type: String, default: "" },
      email: { type: String, default: "" },
      phone: { type: String, default: "" },
      /** Service code printed on the bill */
      sac: { type: String, default: "998319" },
    },
    gstPercent: { type: Number, default: 18 },
    prefix: { type: String, default: "AC" },
    /** Changes to the yearly plans, by plan id (lib/plan-features.ts) */
    plans: { type: Object, default: {} },
    /** Our own message prices by country, where they differ from Meta's (lib/price-list.ts) */
    prices: { type: Object, default: {} },
    /** What one nearby search costs, for accounts without an own price (lib/nearby-price.ts). 0 = free */
    nearbySearchPrice: { type: Number, default: 0 },
    /** Razorpay plan ids for auto-pay, one for every price (lib/autopay.ts) */
    razorpayPlans: { type: Object, default: {} },
    /** The mail account for codes (lib/mailer.ts): { host, port, user, from, passEnc } */
    mail: { type: Object, default: {} },
    /** Free demo and shortest plan time (SignupRules in lib/plan-features.ts) */
    signup: { type: Object, default: {} },
    /** The order of the menu for everybody (lib/menu-order.ts). null = the usual order */
    menuOrder: { type: Object, default: null },
    /** Last bill number of each financial year, e.g. { "26-27": 41 } */
    last: { type: Object, default: {} },
  },
  { timestamps: true },
);
dropOldModel("BillingProfile", BillingProfileSchema);

export default mongoose.models.BillingProfile || mongoose.model("BillingProfile", BillingProfileSchema);
