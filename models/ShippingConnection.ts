import mongoose, { Schema, Model } from "mongoose";
import type { Pickup, ShipAppId } from "@/lib/shipping/apps";

/** A shipping app (Shiprocket, Delhivery, NimbusPost, iThink Logistics) connected by one dashboard. */
export interface IShippingConnection {
  _id: mongoose.Types.ObjectId;
  userId: string;
  app: ShipAppId;
  /** JSON of the login or keys, encrypted (lib/totp.ts). Never sent to the browser. */
  credentialsEnc: string;
  pickup: Pickup | null;
}

const ShippingConnectionSchema = new Schema<IShippingConnection>(
  {
    userId: { type: String, required: true },
    app: { type: String, enum: ["shiprocket", "delhivery", "nimbuspost", "ithink"], required: true },
    credentialsEnc: { type: String, required: true },
    pickup: { type: Object, default: null },
  },
  { timestamps: true }
);
ShippingConnectionSchema.index({ userId: 1, app: 1 }, { unique: true });

const ShippingConnection: Model<IShippingConnection> =
  (mongoose.models.ShippingConnection as Model<IShippingConnection>) || mongoose.model<IShippingConnection>("ShippingConnection", ShippingConnectionSchema);

export default ShippingConnection;
