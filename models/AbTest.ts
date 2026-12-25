import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** Two versions of a campaign go to a few people first; the better one goes to the rest (lib/ab-test.ts). */
const AbTestSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    /** The saved campaigns that were chosen */
    a: { type: String, required: true },
    b: { type: String, required: true },
    /** The two small campaigns, and the one for the rest */
    testA: { type: String, default: "" },
    testB: { type: String, default: "" },
    final: { type: String, default: "" },
    /** People who wait for the winner: their places in the list of campaign A */
    rest: { type: [Number], default: [] },
    tested: { type: Number, default: 0 },
    by: { type: String, enum: ["read", "reply", "click"], default: "read" },
    decideAt: { type: Date, required: true },
    status: { type: String, enum: ["running", "deciding", "done", "problem"], default: "running" },
    lockedAt: { type: Date, default: null },
    winner: { type: String, enum: ["", "a", "b"], default: "" },
    rateA: { type: Number, default: 0 },
    rateB: { type: Number, default: 0 },
    note: { type: String, default: "" },
  },
  { timestamps: true },
);
AbTestSchema.index({ status: 1, decideAt: 1 });
dropOldModel("AbTest", AbTestSchema);

export default mongoose.models.AbTest || mongoose.model("AbTest", AbTestSchema);
