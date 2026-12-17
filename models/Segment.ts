import mongoose from "mongoose";

const ConditionSchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    operator: { type: String, required: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
    value2: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const GroupSchema = new mongoose.Schema(
  {
    match: { type: String, enum: ["all", "any"], default: "all" },
    conditions: { type: [ConditionSchema], default: [] },
  },
  { _id: false }
);

const SegmentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenantId: { type: String, default: null, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: "", trim: true, maxlength: 300 },

    // "everyone" = saved contacts + anyone you've chatted with or sent a campaign to
    audience: { type: String, enum: ["everyone", "contacts", "upload"], default: "everyone" },
    // audience "upload": the numbers from the uploaded file / pasted list
    staticContacts: { type: [{ _id: false, phone: String, name: String }], default: [] },
    staticCount: { type: Number, default: 0 },
    baseSegments: { type: [String], default: [] },    // start from members of these segments
    excludeSegments: { type: [String], default: [] }, // remove members of these segments
    match: { type: String, enum: ["all", "any"], default: "all" },
    groups: { type: [GroupSchema], default: [] },

    lastCount: { type: Number, default: null },
    lastComputedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SegmentSchema.index({ userId: 1, name: 1 });

// Recompile if a running dev server cached the schema before "upload" existed.
if (mongoose.models.Segment && !mongoose.models.Segment.schema.path("staticContacts")) {
  mongoose.deleteModel("Segment");
}

export default mongoose.models.Segment || mongoose.model("Segment", SegmentSchema);
