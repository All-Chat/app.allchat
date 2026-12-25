import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** The Google businesses of one AllChat user: loaded reviews and comparisons with others nearby. Nobody signs in to Google for this. */
const GoogleBusinessSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    /** The own businesses on Google Maps with their reviews, last comparison and the older results: SavedHome in lib/nearby */
    homes: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);
dropOldModel("GoogleBusiness", GoogleBusinessSchema);

export default mongoose.models.GoogleBusiness || mongoose.model("GoogleBusiness", GoogleBusinessSchema);
