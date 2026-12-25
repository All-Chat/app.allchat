import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** <site>/l/<code> opens target. Clicks are counted in total and for each day. */
const ShortLinkSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, index: true },
    createdBy: { type: String, default: "" },
    code: { type: String, required: true, unique: true },
    title: { type: String, default: "" },
    target: { type: String, required: true },
    on: { type: Boolean, default: true },
    clicks: { type: Number, default: 0 },
    lastClickAt: { type: Date, default: null },
    /** { "2026-12-25": 4 } in India time */
    days: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false },
);
dropOldModel("ShortLink", ShortLinkSchema);

export default mongoose.models.ShortLink || mongoose.model("ShortLink", ShortLinkSchema);
