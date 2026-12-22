import mongoose, { Schema, models } from "mongoose";

/**
 * A Shopify or WooCommerce store connected by an AllChat account (lib/stores).
 * - Shopify: store domain + the store owner's Dev Dashboard app Client ID / Secret
 *   (client credentials grant). The Client Secret also signs Shopify's webhooks.
 * - WooCommerce: store URL + REST API consumer key / secret; webhooks are signed
 *   with our own `webhookSecret`.
 * `credentialsEnc` is the JSON of the credentials, encrypted (lib/totp encryptSecret).
 */
const EventSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    templateName: { type: String, default: "" },
    templateLanguage: { type: String, default: "" },
    /** Where each {{n}} in the template body comes from, in order (see lib/stores VARIABLES). */
    variables: { type: [String], default: [] },
    /** For a template with a URL button that has a {{1}} suffix. */
    urlButton: { type: String, default: "" },
  },
  { _id: false }
);

const StoreConnectionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["shopify", "woocommerce"], required: true },
    storeUrl: { type: String, required: true }, // https://shop.myshopify.com or https://mystore.com
    storeName: { type: String, default: "" },
    currency: { type: String, default: "" },
    credentialsEnc: { type: String, required: true },
    webhookToken: { type: String, required: true, unique: true, select: false },
    webhookSecret: { type: String, default: "", select: false },
    webhookIds: { type: [String], default: [] },
    enabled: { type: Boolean, default: true },
    status: { type: String, enum: ["ACTIVE", "ERROR"], default: "ACTIVE" },
    lastError: { type: String, default: "" },

    phoneNumberId: { type: String, default: "" }, // which WhatsApp number sends (empty = default)
    defaultCountryCode: { type: String, default: "91" },
    cartDelayMinutes: { type: Number, default: 60, min: 15, max: 1440 },
    events: {
      order_confirmation: { type: EventSchema, default: () => ({}) },
      cod_verification: { type: EventSchema, default: () => ({}) },
      payment_received: { type: EventSchema, default: () => ({}) },
      shipped: { type: EventSchema, default: () => ({}) },
      delivered: { type: EventSchema, default: () => ({}) },
      cart_recovery: { type: EventSchema, default: () => ({}) },
      order_cancelled: { type: EventSchema, default: () => ({}) },
    },

    stats: {
      orders: { type: Number, default: 0 },
      messages: { type: Number, default: 0 },
      cartsRecovered: { type: Number, default: 0 },
      lastWebhookAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

StoreConnectionSchema.index({ userId: 1, platform: 1, storeUrl: 1 }, { unique: true });

export default models.StoreConnection || mongoose.model("StoreConnection", StoreConnectionSchema);
