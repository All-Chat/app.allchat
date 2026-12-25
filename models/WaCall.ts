import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** One WhatsApp call (lib/calls.ts). offer and answer are the connection data of the two sides, needed only while it starts. */
const WaCallSchema = new mongoose.Schema(
  {
    callId: { type: String, required: true, unique: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, default: "" }, // digits only
    name: { type: String, default: "" },
    direction: { type: String, enum: ["in", "out"], required: true },
    /** ringing → connecting (someone took it) → answered → ended; or missed / rejected */
    status: { type: String, enum: ["ringing", "connecting", "answered", "ended", "missed", "rejected"], default: "ringing" },
    offer: { type: String, default: "" },
    answer: { type: String, default: "" },
    byId: { type: String, default: "" },
    byName: { type: String, default: "" },
    answeredAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    seconds: { type: Number, default: 0 },
  },
  { timestamps: true },
);
WaCallSchema.index({ phoneNumberId: 1, createdAt: -1 });
dropOldModel("WaCall", WaCallSchema);

export default mongoose.models.WaCall || mongoose.model("WaCall", WaCallSchema);
