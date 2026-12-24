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
    /** Last bill number of each financial year, e.g. { "26-27": 41 } */
    last: { type: Object, default: {} },
  },
  { timestamps: true },
);
dropOldModel("BillingProfile", BillingProfileSchema);

export default mongoose.models.BillingProfile || mongoose.model("BillingProfile", BillingProfileSchema);
