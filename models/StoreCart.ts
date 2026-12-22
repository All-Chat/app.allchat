import mongoose, { Schema, models } from "mongoose";

/**
 * A cart that may need a WhatsApp reminder: a Shopify abandoned checkout, or a WooCommerce
 * order left at "pending payment". Reminded once, after the store's delay, unless it's completed first.
 */
const StoreCartSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    connectionId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["shopify", "woocommerce"], required: true },
    remoteId: { type: String, required: true }, // Shopify checkout token / WooCommerce order id
    customerName: { type: String, default: "" },
    phone: { type: String, default: "" },
    total: { type: Number, default: 0 },
    currency: { type: String, default: "" },
    items: { type: String, default: "" },
    url: { type: String, default: "" }, // recovery / payment link
    status: { type: String, enum: ["open", "reminded", "recovered", "expired", "failed"], default: "open", index: true },
    remindAt: { type: Date, default: null, index: true },
    remindedAt: { type: Date, default: null },
    recoveredAt: { type: Date, default: null },
    error: { type: String, default: "" },
  },
  { timestamps: true }
);

StoreCartSchema.index({ connectionId: 1, remoteId: 1 }, { unique: true });

export default models.StoreCart || mongoose.model("StoreCart", StoreCartSchema);
