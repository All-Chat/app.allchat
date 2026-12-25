import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** The Google businesses of one AllChat user: the connected Google accounts, and the comparisons with others nearby. */
const GoogleBusinessSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    /**
     * The connected Google accounts. refreshEnc: Google's lasting key, encrypted (lib/totp).
     * appOwnerId: the white label owner whose Google app was used; null: AllChat's own app.
     */
    logins: { type: [{ _id: false, id: String, email: { type: String, default: "" }, refreshEnc: String, appOwnerId: { type: String, default: null } }], default: [], select: false },
    /** The own businesses on Google Maps with their last comparison and the older results: SavedHome in lib/nearby. Works without the sign-in. */
    homes: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);
dropOldModel("GoogleBusiness", GoogleBusinessSchema);

export default mongoose.models.GoogleBusiness || mongoose.model("GoogleBusiness", GoogleBusinessSchema);
