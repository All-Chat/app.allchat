import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** Loyalty points (lib/loyalty.ts). key: one per account, shared by the team (lib/account-key.ts). */
const SettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    on: { type: Boolean, default: false },
    /** The customer gets 1 point for this many rupees */
    rupeesPerPoint: { type: Number, default: 100 },
    /** What one point is worth when it is used, in rupees */
    pointValue: { type: Number, default: 1 },
    /** Fewer points can't be used */
    minUse: { type: Number, default: 1 },
    /** By themselves, when an order or a Live Chat payment link is paid */
    fromOrders: { type: Boolean, default: true },
    fromPayments: { type: Boolean, default: true },
    /** Tell the customer about new points (only inside the 24 hours) */
    notify: { type: Boolean, default: true },
    /** The customer writes this word to see their points */
    word: { type: String, default: "points" },
  },
  { timestamps: true },
);
const MemberSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    name: { type: String, default: "" },
    points: { type: Number, default: 0 },
    earned: { type: Number, default: 0 },
    used: { type: Number, default: 0 },
  },
  { timestamps: true },
);
MemberSchema.index({ key: 1, phone: 1 }, { unique: true });
MemberSchema.index({ key: 1, points: -1 });
const EntrySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    phone: { type: String, required: true },
    points: { type: Number, required: true }, // minus = used or taken back
    note: { type: String, default: "" },
    byName: { type: String, default: "" },
    /** What it was given for, so one order never counts twice */
    ref: { type: String, default: undefined },
  },
  { timestamps: true },
);
EntrySchema.index({ key: 1, phone: 1, createdAt: -1 });
EntrySchema.index({ ref: 1 }, { unique: true, partialFilterExpression: { ref: { $type: "string" } } });

dropOldModel("LoyaltySettings", SettingsSchema);
dropOldModel("LoyaltyMember", MemberSchema);
dropOldModel("LoyaltyEntry", EntrySchema);
export const LoyaltySettings = mongoose.models.LoyaltySettings || mongoose.model("LoyaltySettings", SettingsSchema);
export const LoyaltyMember = mongoose.models.LoyaltyMember || mongoose.model("LoyaltyMember", MemberSchema);
export const LoyaltyEntry = mongoose.models.LoyaltyEntry || mongoose.model("LoyaltyEntry", EntrySchema);
