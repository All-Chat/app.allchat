import mongoose, { Schema, models } from "mongoose";

/** An order from a connected Shopify / WooCommerce store, and the WhatsApp messages sent for it. */
const StoreOrderSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    connectionId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["shopify", "woocommerce"], required: true },
    remoteId: { type: String, required: true },
    orderNumber: { type: String, default: "" },
    customerName: { type: String, default: "" },
    phone: { type: String, default: "", index: true },
    email: { type: String, default: "" },
    total: { type: Number, default: 0 },
    currency: { type: String, default: "" },
    items: { type: String, default: "" }, // "2 × T-shirt, 1 × Cap"
    paymentMethod: { type: String, default: "" },
    isCod: { type: Boolean, default: false },
    financialStatus: { type: String, default: "" },
    status: { type: String, default: "" },
    statusUrl: { type: String, default: "" },
    tracking: { number: String, url: String, company: String },
    cod: {
      status: { type: String, enum: ["", "asked", "confirmed", "cancelled"], default: "" },
      askedAt: { type: Date, default: null },
      answeredAt: { type: Date, default: null },
    },
    messages: {
      type: [{ event: String, at: Date, ok: Boolean, error: String, template: String, _id: false }],
      default: [],
    },
    placedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

StoreOrderSchema.index({ connectionId: 1, remoteId: 1 }, { unique: true });

export default models.StoreOrder || mongoose.model("StoreOrder", StoreOrderSchema);
