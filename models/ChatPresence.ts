import mongoose from "mongoose";

/** Who has AllChat open right now, and which chat. Written by app/api/live every few seconds. */
const ChatPresenceSchema = new mongoose.Schema({
  /** The person at the keyboard */
  _id: { type: String },
  key: { type: String, required: true, index: true },
  name: { type: String, default: "" },
  at: { type: Date, required: true },
  /** AllChat is in front on the screen */
  visible: { type: Boolean, default: true },
  /** "<number>:<phone>" */
  chat: { type: String, default: "" },
  typing: { type: Boolean, default: false },
});
ChatPresenceSchema.index({ at: 1 }, { expireAfterSeconds: 3600 });

export default mongoose.models.ChatPresence || mongoose.model("ChatPresence", ChatPresenceSchema);
