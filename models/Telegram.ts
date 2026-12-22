import mongoose, { Schema } from "mongoose";

/**
 * Telegram channel: one bot per AllChat account (the account owner's id is `userId`;
 * team members work on their owner's bot), the people who message it, the messages,
 * and broadcasts sent to everyone.
 */

const TelegramBotSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    botId: { type: String, required: true, index: true },
    username: { type: String, default: "" },
    firstName: { type: String, default: "" },
    tokenEnc: { type: String, required: true }, // encrypted bot token, never sent to the browser
    tokenHint: { type: String, default: "" }, // last 4 characters, to recognise it
    webhookSecret: { type: String, required: true },
    welcomeMessage: { type: String, default: "" }, // sent automatically when someone presses Start
    connectedBy: { type: String, default: null },
    connectedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const TelegramChatSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    botId: { type: String, required: true },
    chatId: { type: String, required: true }, // Telegram's chat id
    type: { type: String, default: "private" }, // private, group, supergroup, channel
    title: { type: String, default: "" },
    firstName: { type: String, default: "" },
    lastName: { type: String, default: "" },
    username: { type: String, default: "" },
    languageCode: { type: String, default: "" },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastText: { type: String, default: "" },
    lastDirection: { type: String, enum: ["in", "out"], default: "in" },
    unread: { type: Number, default: 0 },
    blocked: { type: Boolean, default: false }, // the person stopped / blocked the bot
    flow: { type: Schema.Types.Mixed, default: null }, // workflow position: { workflowId, stepId, at }
    startedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
TelegramChatSchema.index({ userId: 1, botId: 1, chatId: 1 }, { unique: true });
TelegramChatSchema.index({ userId: 1, botId: 1, lastMessageAt: -1 });

const TelegramMessageSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    chat: { type: Schema.Types.ObjectId, ref: "TelegramChat", required: true, index: true },
    direction: { type: String, enum: ["in", "out"], required: true },
    kind: { type: String, default: "text" }, // text, photo, video, document, voice, audio, sticker, location, contact, other
    text: { type: String, default: "" },
    fileId: { type: String, default: "" },
    fileName: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    tgMessageId: { type: Number, default: null },
    status: { type: String, enum: ["received", "sent", "failed"], default: "received" },
    error: { type: String, default: "" },
    sentBy: { type: String, default: null },
    sentByName: { type: String, default: "" },
    broadcastId: { type: Schema.Types.ObjectId, ref: "TelegramBroadcast", default: null },
  },
  { timestamps: true }
);
TelegramMessageSchema.index({ chat: 1, createdAt: -1 });

const TelegramBroadcastSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    botId: { type: String, required: true },
    text: { type: String, default: "" }, // may hold *bold* _italic_ and {first_name} variables
    media: {
      kind: { type: String, default: "" }, // photo, video, animation, document
      name: { type: String, default: "" }, // stored file, deleted after sending
      fileName: { type: String, default: "" },
      size: { type: Number, default: 0 },
      fileId: { type: String, default: "" }, // Telegram's copy after the first send (used when resuming)
    },
    // Buttons under the message: "url" opens a link, "reply" is tapped (counted in the report)
    buttons: {
      type: [{ _id: false, type: { type: String, enum: ["url", "reply"], default: "url" }, label: String, url: String }],
      default: [],
    },
    clicks: { type: [Number], default: [] }, // taps per reply button (same order as buttons)
    status: { type: String, enum: ["draft", "scheduled", "sending", "stopped", "done", "failed"], default: "draft", index: true },
    scheduledAt: { type: Date, default: null },
    stopRequested: { type: Boolean, default: false },
    error: { type: String, default: "" },
    // "Edit for everyone" on a sent broadcast: Telegram edits the message people already got
    edit: {
      status: { type: String, default: "" }, // "", "editing", "done"
      done: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      at: { type: Date, default: null },
    },
    startedAt: { type: Date, default: null },
    total: { type: Number, default: 0 },
    sent: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    blocked: { type: Number, default: 0 },
    createdBy: { type: String, default: null },
    createdByName: { type: String, default: "" },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const TelegramBot = mongoose.models.TelegramBot || mongoose.model("TelegramBot", TelegramBotSchema);
export const TelegramChat = mongoose.models.TelegramChat || mongoose.model("TelegramChat", TelegramChatSchema);
export const TelegramMessage = mongoose.models.TelegramMessage || mongoose.model("TelegramMessage", TelegramMessageSchema);
export const TelegramBroadcast = mongoose.models.TelegramBroadcast || mongoose.model("TelegramBroadcast", TelegramBroadcastSchema);
