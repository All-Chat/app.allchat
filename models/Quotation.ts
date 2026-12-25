import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** A price quote sent in the chat (lib/quotes.ts). All amounts are rupees. */
const QuotationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    no: { type: Number, required: true },
    /** The account that owns the WhatsApp number, and the one whose Razorpay is used when that has none */
    ownerId: { type: String, required: true },
    teamOwnerId: { type: String, default: "" },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    name: { type: String, default: "" },
    business: { type: String, default: "" },
    items: { type: [{ _id: false, name: String, qty: Number, price: Number }], default: [] },
    discount: { type: Number, default: 0 },
    /** Percent, e.g. 18 */
    tax: { type: Number, default: 0 },
    total: { type: Number, required: true },
    note: { type: String, default: "" },
    validUntil: { type: Date, default: null },
    /** Send a payment link by itself when the customer accepts */
    payLink: { type: Boolean, default: true },
    status: { type: String, enum: ["sent", "accepted", "declined", "paid", "cancelled"], default: "sent" },
    answeredAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    /** Why the payment link could not be sent */
    payNote: { type: String, default: "" },
    /** The page with the whole quote: /quote/<token> */
    token: { type: String, required: true, unique: true },
    createdBy: { type: String, default: "" },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true },
);
QuotationSchema.index({ key: 1, createdAt: -1 });
QuotationSchema.index({ key: 1, no: 1 }, { unique: true });
dropOldModel("Quotation", QuotationSchema);

export default mongoose.models.Quotation || mongoose.model("Quotation", QuotationSchema);
