import mongoose from "mongoose";

/** Website Chat Widget: a WhatsApp chat button a business puts on its own website. */
const WebWidgetSchema = new mongoose.Schema(
  {
    // Owner (same multi-tenant pattern as Smart QR / Form)
    userId: { type: String, required: true, index: true },
    tenantId: { type: String, default: null, index: true },
    createdBy: { type: String, default: null },

    // Public id used in the embed script: /api/widget/<publicId>.js
    publicId: { type: String, required: true, unique: true, index: true },

    name: { type: String, default: "My website" },
    numberId: { type: String, default: "" }, // whatsappPhoneNumberId of the connected number (if picked)
    phone: { type: String, default: "" }, // digits only, used in wa.me
    businessName: { type: String, default: "" },
    message: { type: String, default: "" },
    buttonText: { type: String, default: "Chat with us" },
    color: { type: String, default: "#25D366" },
    position: { type: String, enum: ["left", "right"], default: "right" },
    greeting: { type: String, default: "" },
    greetingDelay: { type: Number, default: 3 },
    hoursNote: { type: String, default: "" },
    showOnMobile: { type: Boolean, default: true },
    showOnDesktop: { type: Boolean, default: true },
    desktopQr: { type: Boolean, default: true },
    enabled: { type: Boolean, default: true },

    stats: {
      clicks: { type: Number, default: 0 },
      mobile: { type: Number, default: 0 },
      desktop: { type: Number, default: 0 },
      daily: { type: Map, of: Number, default: {} }, // "YYYY-MM-DD" -> clicks
      lastClickAt: { type: Date, default: null },
    },

    // Where the script was last loaded from (so we can say "Live on example.com")
    lastSeenAt: { type: Date, default: null },
    lastSeenHost: { type: String, default: "" },
  },
  { timestamps: true }
);

export default mongoose.models.WebWidget || mongoose.model("WebWidget", WebWidgetSchema);
