import mongoose from "mongoose";

/** A 6-digit code sent by email (lib/email-codes.ts). Only its hash is kept; it is gone after an hour, and works for 10 minutes. */
const EmailCodeSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  purpose: { type: String, enum: ["password", "email"], required: true },
  email: { type: String, required: true },
  hash: { type: String, required: true },
  tries: { type: Number, default: 0 },
  used: { type: Boolean, default: false },
  ip: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now, expires: 3600 },
});

export default mongoose.models.EmailCode || mongoose.model("EmailCode", EmailCodeSchema);
