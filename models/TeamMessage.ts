import mongoose from "mongoose";

// ✅ Shared team inbox message. A top-level message (parentMessageId: null)
// is a "thread". Replies reference parentMessageId. Scoped to teamId, which
// is always the TENANT'S tenantId — both the tenant and all its sub-users
// share the same teamId, so everyone on the team sees the same inbox.
//
// recipientId: null  -> visible to the whole team
// recipientId: <id>  -> private thread, visible only to sender + that recipient
const TeamMessageSchema = new mongoose.Schema({
  teamId: { type: String, index: true }, // = tenant's tenantId
  parentMessageId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  subject: { type: String, default: "" },
  body: { type: String, default: "" },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  senderName: { type: String },
  recipientId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true }, // null = whole team
  recipientName: { type: String, default: null },
  readBy: { type: [String], default: [] }, // array of userId strings who have read this message

  // ───── Media attachment fields ─────
  mediaId: { type: mongoose.Schema.Types.ObjectId, ref: "TeamMessageMedia", default: null },
  mediaType: { type: String, default: null }, // "image" | "video" | "audio" | "document"
  mediaName: { type: String, default: null }, // original file name
  mediaMime: { type: String, default: null }, // e.g. "image/png"
  mediaSize: { type: Number, default: null }, // bytes

  createdAt: { type: Date, default: Date.now },
});
export const TeamMessage = mongoose.models.TeamMessage || mongoose.model("TeamMessage", TeamMessageSchema);

// ✅ Binary blob storage for team inbox attachments. Kept in a separate
// collection so the lightweight TeamMessage documents (used in list/thread
// queries) never need to load full file bytes.
const TeamMessageMediaSchema = new mongoose.Schema({
  teamId: { type: String, index: true },
  data: { type: Buffer, required: true },
  mime: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});
export const TeamMessageMedia =
  mongoose.models.TeamMessageMedia || mongoose.model("TeamMessageMedia", TeamMessageMediaSchema);
