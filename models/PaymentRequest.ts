import mongoose from "mongoose";

/** A payment message sent with an "Order details" template (lib/payment-requests.ts). Meta knows it by its reference. */
const PaymentRequestSchema = new mongoose.Schema(
  {
    /** The account that owns the template */
    userId: { type: String, required: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    reference: { type: String, required: true, unique: true },
    templateName: { type: String, default: "" },
    amount: { type: Number, required: true }, // paise
    status: { type: String, enum: ["PENDING", "PAID", "FAILED"], default: "PENDING" },
    transactionId: { type: String, default: "" },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true },
);
PaymentRequestSchema.index({ userId: 1, phoneNumberId: 1, phone: 1, createdAt: -1 });

export default mongoose.models.PaymentRequest || mongoose.model("PaymentRequest", PaymentRequestSchema);
