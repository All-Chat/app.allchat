
import mongoose, { Schema, Model } from "mongoose";

export interface IMetaCatalogConnection {
  userId: string;
  tenantId?: string | null;
  catalogId: string;
  businessId?: string | null;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  lastError?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const MetaCatalogConnectionSchema =
  new Schema<IMetaCatalogConnection>(
    {
      userId: {
        type: String,
        required: true,
        index: true,
        trim: true,
      },

      tenantId: {
        type: String,
        default: null,
        index: true,
      },

      catalogId: {
        type: String,
        required: true,
        trim: true,
      },

      businessId: {
        type: String,
        default: null,
        trim: true,
      },

      status: {
        type: String,
        enum: ["CONNECTED", "DISCONNECTED", "ERROR"],
        default: "CONNECTED",
        index: true,
      },

      lastError: {
        type: String,
        default: null,
      },
    },
    {
      timestamps: true,
    }
  );

// A tenant can connect multiple Meta catalogues.
// Each catalogue should appear only once within a tenant.
MetaCatalogConnectionSchema.index(
  { tenantId: 1, catalogId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      tenantId: { $type: "string" },
    },
  }
);

// Regular users without a tenant have their own catalogue scope.
MetaCatalogConnectionSchema.index(
  { userId: 1, catalogId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      tenantId: null,
    },
  }
);

const MetaCatalogConnection: Model<IMetaCatalogConnection> =
  (mongoose.models
    .MetaCatalogConnection as Model<IMetaCatalogConnection>) ||
  mongoose.model<IMetaCatalogConnection>(
    "MetaCatalogConnection",
    MetaCatalogConnectionSchema
  );

export default MetaCatalogConnection;
