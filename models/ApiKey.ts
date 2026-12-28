import mongoose, { Schema, models } from "mongoose";

/**
 * API keys for the public REST API (/api/v1/*).
 * A SHA-256 hash is stored; the key itself is kept encrypted, for the guide of the admin and to
 * show it again after its password. Older keys only have the hash.
 */
const ApiKeySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    prefix: { type: String, required: true },
    hash: { type: String, required: true, unique: true },
    /** Encrypted with lib/totp.ts. Stays when the key is turned off, so the admin can restore it */
    secret: { type: String, default: "", select: false },
    /** Hash of the password that shows the key again */
    viewPassword: { type: String, default: "", select: false },
    /** Titles of lib/rest-api.ts this key may use. Empty = everything */
    groups: { type: [String], default: [] },
    /** May have customers of its own (lib/integrations/api-customers.ts). Only the AllChat admin gives this */
    customers: { type: Boolean, default: false },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default models.ApiKey || mongoose.model("ApiKey", ApiKeySchema);
