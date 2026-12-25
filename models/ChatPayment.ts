import mongoose from "mongoose";

/** A Razorpay payment link sent from Live Chat (lib/chat-payments.ts). Shop orders keep theirs in Order. */
const ChatPaymentSchema = new mongoose.Schema(
  {
    /** The account that owns the WhatsApp number */
    userId: { type: String, required: true, index: true },
    /** The account whose Razorpay gets the money */
    razorpayUserId: { type: String, required: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    amount: { type: Number, required: true }, // rupees
    note: { type: String, default: "" },
    linkId: { type: String, default: "", index: true },
    url: { type: String, default: "" },
    status: { type: String, enum: ["PENDING", "PAID", "CANCELLED", "EXPIRED"], default: "PENDING" },
    paymentId: { type: String, default: "" },
    paidAt: { type: Date, default: null },
    /** Paid for this quotation (lib/quotes.ts) */
    quotationId: { type: String, default: "" },
    createdBy: { type: String, default: "" },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true },
);
ChatPaymentSchema.index({ phoneNumberId: 1, phone: 1, createdAt: -1 });

export default mongoose.models.ChatPayment || mongoose.model("ChatPayment", ChatPaymentSchema);
