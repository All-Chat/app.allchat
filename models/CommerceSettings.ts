import { Schema, models, model } from "mongoose";

/**
 * Per-account WhatsApp shop / order settings.
 * Razorpay secrets are never returned to the browser (select: false).
 */
const CommerceSettingsSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },

    orderPrefix: { type: String, default: "AC" },
    nextOrderNumber: { type: Number, default: 1001 },

    /* Checkout in chat */
    autoReplyOnOrder: { type: Boolean, default: true },
    askAddress: { type: Boolean, default: true },
    codEnabled: { type: Boolean, default: true },
    onlineEnabled: { type: Boolean, default: false },

    /* Razorpay payment links */
    razorpayKeyId: { type: String, default: "" },
    razorpayKeySecret: { type: String, default: "", select: false },
    razorpayWebhookSecret: { type: String, default: "", select: false },

    /* Stock */
    blockOutOfStock: { type: Boolean, default: true },

    /* Status updates after the 24h window (approved UTILITY templates) */
    templateLanguage: { type: String, default: "en" },
    statusTemplates: {
      CONFIRMED: { type: String, default: "" },
      SHIPPED: { type: String, default: "" },
      DELIVERED: { type: String, default: "" },
      CANCELLED: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

export default models.CommerceSettings || model("CommerceSettings", CommerceSettingsSchema);
