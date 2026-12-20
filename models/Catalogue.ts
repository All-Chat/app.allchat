import mongoose, { Schema, models, model } from "mongoose";

const CatalogueSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // Text (new) or ObjectId (older catalogues); see lib/catalogue-owner.ts
    tenantId: {
      type: Schema.Types.Mixed,
      default: null,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    description: {
      type: String,
      default: "",
      maxlength: 3000,
    },

    slug: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    productIds: [
      {
        type: Schema.Types.ObjectId,
        ref: "Product",
      },
    ],

    coverImageData: {
      type: Buffer,
      default: undefined,
      select: false,
    },

    coverImageMimeType: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["DRAFT", "PUBLISHED"],
      default: "DRAFT",
    },

    metaCatalogId: {
      type: String,
      default: null,
    },

    metaSyncStatus: {
      type: String,
      enum: ["NOT_CONNECTED", "PENDING", "SYNCED", "ERROR"],
      default: "NOT_CONNECTED",
    },

    metaSyncError: {
      type: String,
      default: null,
    },

    metaSyncedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

CatalogueSchema.index(
  { userId: 1, tenantId: 1, slug: 1 },
  { unique: true }
);

const Catalogue =
  models.Catalogue || model("Catalogue", CatalogueSchema);

export default Catalogue;