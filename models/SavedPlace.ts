import mongoose, { Schema, type Model } from "mongoose";

/** A company or place someone added to an ad (free search or a Google Maps link), so it can be found by name next time. */
export interface ISavedPlace {
  userId: mongoose.Types.ObjectId; // account owner, shared with their team
  nameKey: string; // name in plain small letters + rough position
  name: string;
  detail: string; // address, when known
  lat: number;
  lng: number;
  updatedAt?: Date;
}

const schema = new Schema<ISavedPlace>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    nameKey: { type: String, required: true },
    name: { type: String, required: true },
    detail: { type: String, default: "" },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { timestamps: true }
);
schema.index({ userId: 1, nameKey: 1 }, { unique: true });

const SavedPlace: Model<ISavedPlace> = mongoose.models.SavedPlace || mongoose.model<ISavedPlace>("SavedPlace", schema);
export default SavedPlace;
