import mongoose, { Schema, Model } from "mongoose";

/**
 * Payment methods AllChat has seen on a Meta ad account.
 * Meta's API only tells us the *current* method, so every new one is remembered here:
 * that's how the Billing page can show "previous payment methods".
 * Only Meta's display text (e.g. "Visa *1234") is stored — never card numbers.
 */
export interface IMetaPaymentMethod {
  userId: string;
  adAccountId: string; // act_123
  key: string; // funding id, or type + display text
  display: string;
  type: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

const MetaPaymentMethodSchema = new Schema<IMetaPaymentMethod>(
  {
    userId: { type: String, required: true, index: true },
    adAccountId: { type: String, required: true },
    key: { type: String, required: true },
    display: { type: String, default: "" },
    type: { type: Number, default: 0 },
    firstSeenAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

MetaPaymentMethodSchema.index({ userId: 1, adAccountId: 1, key: 1 }, { unique: true });

const MetaPaymentMethod: Model<IMetaPaymentMethod> =
  (mongoose.models.MetaPaymentMethod as Model<IMetaPaymentMethod>) ||
  mongoose.model<IMetaPaymentMethod>("MetaPaymentMethod", MetaPaymentMethodSchema);

export default MetaPaymentMethod;
