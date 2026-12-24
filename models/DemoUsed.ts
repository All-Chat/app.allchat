import mongoose from "mongoose";

/**
 * Who already had a free demo: "google:<id>", "phone:<mobile number typed at signup>" or "number:<WhatsApp phone number id>". It stays when the account is
 * deleted, so nobody gets a second demo. The unique key also stops two signups at the same moment.
 */
const DemoUsedSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  userId: { type: String, default: "" },
  at: { type: Date, default: Date.now },
});

export default mongoose.models.DemoUsed || mongoose.model("DemoUsed", DemoUsedSchema);
