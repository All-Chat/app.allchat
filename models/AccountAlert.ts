import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** Something the account should know: low balance, a WhatsApp number in trouble, a rejected template… (lib/alerts.ts) */
const AccountAlertSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    /** The same event is never saved twice for one user */
    key: { type: String, required: true },
    kind: { type: String, enum: ["balance", "number", "template", "message", "lead", "plan"], required: true },
    level: { type: String, enum: ["warning", "danger", "good"], default: "warning" },
    title: { type: String, required: true },
    text: { type: String, default: "" },
    link: { type: String, default: "" },
    dismissedAt: { type: Date, default: null },
    /** "sent", why it was not sent, or "" when no WhatsApp number was given */
    whatsapp: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now, expires: 90 * 24 * 3600 },
  },
);
AccountAlertSchema.index({ userId: 1, key: 1 }, { unique: true });

dropOldModel("AccountAlert", AccountAlertSchema);

export default mongoose.models.AccountAlert || mongoose.model("AccountAlert", AccountAlertSchema);
