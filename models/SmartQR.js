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
    // Which parts of the customer page are shown
    sections: {
      header: { type: Boolean, default: true }, // logo, name, welcome
      stamp: { type: Boolean, default: true }, // stamp card
      bonus: { type: Boolean, default: true }, // bonus stamps
      links: { type: Boolean, default: true }, // link buttons
    },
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
      // After the reward is given: true = start a new card, false = finished (one card per customer)
      restart: { type: Boolean, default: true },
      // Message shown when the card is full / a gift is won
      winMessage: { type: String, default: "Show this screen at the counter to collect your gift." },
      // Details asked from the customer the first time
      form: {
        name: { type: String, default: "required" }, // required | optional | hidden
        phone: { type: String, default: "optional" },
        custom: [
          {
            _id: false,
            id: String,
            label: String,
            type: { type: String, default: "text" }, // text | number | email | date | select
            options: [String], // for select
            required: { type: Boolean, default: false },
          },
        ],
      },
      // Gift wheel: when the card is full the customer spins and wins one gift.
      // canWin/weight are secret (never sent to customers): a gift can show on the wheel but never be picked.
      gifts: [
        {
          _id: false,
          id: String,
          name: String,
          image: String, // small data URL
          canWin: { type: Boolean, default: true },
          weight: { type: Number, default: 10 }, // relative chance
        },
      ],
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
