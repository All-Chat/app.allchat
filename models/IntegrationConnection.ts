import mongoose, { Schema, models } from "mongoose";

/**
 * One connected app for one account (see lib/integrations).
 *
 * - `token` is the secret part of the app's inbound URL
 *   (/api/integrations/inbound/<token>); it is never shown to other users.
 * - `signingSecret` signs outgoing webhook calls (X-AllChat-Signature).
 * - `config` holds the app's settings: outgoing URL, events, inbound defaults.
 */
const IntegrationConnectionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    appId: { type: String, required: true },
    enabled: { type: Boolean, default: true },

    token: { type: String, required: true, unique: true, select: false },
    signingSecret: { type: String, required: true, select: false },

    config: {
      /** Outgoing: where events are POSTed (generic webhook, Zapier hook, Slack/Teams incoming webhook…). */
      url: { type: String, default: "" },
      events: { type: [String], default: [] },

      /** Inbound: what to do with a lead/contact that arrives. */
      tags: { type: [String], default: [] },
      leadTypeId: { type: String, default: "" },
      templateName: { type: String, default: "" },
      templateLanguage: { type: String, default: "" },
      phoneNumberId: { type: String, default: "" },
      defaultCountryCode: { type: String, default: "91" },
    },

    stats: {
      inboundCount: { type: Number, default: 0 },
      outboundCount: { type: Number, default: 0 },
      lastInboundAt: { type: Date, default: null },
      lastOutboundAt: { type: Date, default: null },
      lastStatus: { type: String, default: "" },
      lastError: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

IntegrationConnectionSchema.index({ userId: 1, appId: 1 }, { unique: true });

if (process.env.NODE_ENV === "development" && models.IntegrationConnection) {
  delete mongoose.models.IntegrationConnection;
}

export default models.IntegrationConnection || mongoose.model("IntegrationConnection", IntegrationConnectionSchema);
