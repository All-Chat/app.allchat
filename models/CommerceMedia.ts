import { Schema, models, model } from "mongoose";

/**
 * Media uploaded for commerce template cards (carousel card images/videos).
 * Served publicly through /api/ecommerce/meta/media/[id] with an HMAC
 * signature so Meta can download it when the template is sent.
 */
const CommerceMediaSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fileName: { type: String, default: "" },
    mimeType: { type: String, required: true },
    size: { type: Number, default: 0 },
    data: { type: Buffer, required: true, select: false },
  },
  { timestamps: true }
);

export default models.CommerceMedia || model("CommerceMedia", CommerceMediaSchema);
