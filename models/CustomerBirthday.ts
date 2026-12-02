import mongoose from "mongoose";

const CustomerBirthdaySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tenantId: { type: String, default: null, index: true },

    phone: { type: String, required: true },
    name: { type: String, default: "Customer" },
    day: { type: Number, required: true, min: 1, max: 31 },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, default: null },

    source: { type: String, enum: ["whatsapp", "manual"], default: "manual" },
    phoneNumberId: { type: String, default: null },

    lastWishedYear: { type: Number, default: null },
    lastWishError: { type: String, default: null },
  },
  { timestamps: true }
);

CustomerBirthdaySchema.index({ userId: 1, phone: 1 }, { unique: true });
CustomerBirthdaySchema.index({ month: 1, day: 1 });

export default mongoose.models.CustomerBirthday ||
  mongoose.model("CustomerBirthday", CustomerBirthdaySchema);
