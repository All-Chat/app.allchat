import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

/** One question to a customer about a chat, and the answer (lib/chat-rating.ts). */
const ChatRatingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    phoneNumberId: { type: String, required: true },
    phone: { type: String, required: true }, // digits only
    name: { type: String, default: "" },
    askedBy: { type: String, default: "" },
    askedByName: { type: String, default: "" },
    /** 0 = no answer yet */
    stars: { type: Number, default: 0, min: 0, max: 5 },
    answeredAt: { type: Date, default: null },
    /** What the customer wrote after giving few stars */
    comment: { type: String, default: "" },
    /** The time until which the next message counts as that comment */
    commentUntil: { type: Date, default: null },
  },
  { timestamps: true },
);
ChatRatingSchema.index({ key: 1, createdAt: -1 });
ChatRatingSchema.index({ phoneNumberId: 1, phone: 1, createdAt: -1 });
dropOldModel("ChatRating", ChatRatingSchema);

export default mongoose.models.ChatRating || mongoose.model("ChatRating", ChatRatingSchema);
