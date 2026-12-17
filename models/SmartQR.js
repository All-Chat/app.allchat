import mongoose from "mongoose";

const LinkSchema = new mongoose.Schema(
  {
    id: String,
    type: String, // instagram, google, maps, whatsapp, website ...
    label: String,
    sub: String,
    url: String,
    enabled: { type: Boolean, default: true },
  },
  { _id: false }
);

const SmartQRSchema = new mongoose.Schema(
  {
    // Owner (same multi-tenant pattern as Form)
    userId: { type: String, required: true, index: true },
    tenantId: { type: String, default: null, index: true },
    createdBy: { type: String, default: null },

    slug: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    tagline: String,
    greeting: String,
    logo: String, // small data URL
    theme: {
      color: { type: String, default: "#0f5e46" },
      page: { type: String, default: "clean" },
    },
    links: { type: [LinkSchema], default: [] },
    stamp: {
      enabled: { type: Boolean, default: true },
      total: { type: Number, default: 5 },
      reward: { type: String, default: "A coffee on us" },
      cooldownHours: { type: Number, default: 20 },
      // In-shop checks so people can't collect stamps from home
      geo: {
        enabled: { type: Boolean, default: false },
        lat: Number,
        lng: Number,
        radius: { type: Number, default: 150 }, // metres
      },
      // Staff code: "rotating" = changes every 2 minutes on a screen; "onetime" = staff press "Get code", each works once
      counter: {
        enabled: { type: Boolean, default: false },
        mode: { type: String, default: "rotating" },
        digits: { type: Number, default: 4 },
      },
      counterSecret: String,
      // Bonus stamps for actions like "Follow us on Instagram". Each task gives one stamp, once per customer.
      tasks: [
        {
          _id: false,
          id: String,
          linkId: String, // which link on the page the customer must open
          label: String, // e.g. "Follow us on Instagram"
          enabled: { type: Boolean, default: true },
        },
      ],
      taskVerify: { type: String, default: "auto" }, // "auto" = stamp straight away, "staff" = staff approve first
    },
    design: { type: mongoose.Schema.Types.Mixed, default: {} },
    stats: {
      scans: { type: Number, default: 0 },
      clicks: { type: Map, of: Number, default: {} },
      daily: { type: Map, of: Number, default: {} },
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.models.SmartQR || mongoose.model("SmartQR", SmartQRSchema);
