import mongoose, { Schema, models } from "mongoose";

/**
 * API keys for the public REST API (/api/v1/*).
 * Only a SHA-256 hash is stored; the full key is shown once when created.
 */
const ApiKeySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    prefix: { type: String, required: true },
    hash: { type: String, required: true, unique: true },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default models.ApiKey || mongoose.model("ApiKey", ApiKeySchema);
