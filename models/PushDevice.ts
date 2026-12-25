import mongoose from "mongoose";

/** A phone or computer that gets alerts also when AllChat is closed (lib/push.ts). */
const PushDeviceSchema = new mongoose.Schema(
  {
    personId: { type: String, required: true, index: true },
    key: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
    name: { type: String, default: "" },
  },
  { timestamps: true },
);
export default mongoose.models.PushDevice || mongoose.model("PushDevice", PushDeviceSchema);

/** The server's own key pair for push alerts, made by itself the first time. */
const PushKeySchema = new mongoose.Schema({ _id: { type: String }, publicKey: String, privateEnc: String });
export const PushKey = mongoose.models.PushKey || mongoose.model("PushKey", PushKeySchema);
