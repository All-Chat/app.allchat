import mongoose from "mongoose";
import { dropOldModel } from "../lib/fresh-model";

export const STOP_WORDS = ["stop", "unsubscribe", "opt out", "stop promotions"];
export const START_WORDS = ["start", "subscribe"];

/** Automatic STOP and chat rating, one per account (key: lib/account-key.ts). */
const ChatOptionsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    stopOn: { type: Boolean, default: true },
    stopWords: { type: [String], default: STOP_WORDS },
    startWords: { type: [String], default: START_WORDS },
    /** Empty = no answer is sent */
    stopReply: { type: String, default: "You will not get any more offers from us. Write START if you want them again." },
    startReply: { type: String, default: "Welcome back! You will get our offers again." },
    /** Ask by itself when a chat is marked as Done */
    ratingOn: { type: Boolean, default: false },
    ratingText: { type: String, default: "Thank you for chatting with us. How was our service?" },
    ratingThanks: { type: String, default: "Thank you for your rating!" },
    /** Sent instead of the thanks after 1 to 3 stars; the next message is saved as the comment. Empty = the normal thanks */
    ratingLowText: { type: String, default: "Thank you for telling us. What could we do better?" },
    /** Added to the thanks after 4 or 5 stars, e.g. a Google review page */
    ratingLink: { type: String, default: "" },
    /** A chat with 1 or 2 stars is open and unread again */
    ratingReopen: { type: Boolean, default: true },
    /** Away message (lib/away.ts) */
    awayOn: { type: Boolean, default: false },
    awayText: { type: String, default: "Thank you for your message. We are closed right now and will answer you as soon as we are back." },
    awayZone: { type: String, default: "Asia/Kolkata" },
    awayDays: { type: mongoose.Schema.Types.Mixed, default: () => Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { enabled: d !== "sun", open: "10:00", close: "19:00" }])) },
    /** Closed the whole time until then, e.g. a holiday */
    awayUntil: { type: Date, default: null },
    /** Share new chats in the team (lib/assign.ts) */
    shareOn: { type: Boolean, default: false },
    shareMode: { type: String, enum: ["turn", "least"], default: "turn" },
    /** User ids; empty = every team member except the main account */
    shareTo: { type: [String], default: [] },
    shareOnline: { type: Boolean, default: false },
    /** A finished chat goes to the next person when the customer writes again */
    shareAgain: { type: Boolean, default: false },
    /** Blue ticks and "typing…" for the customer (lib/read-ticks.ts) */
    readTicks: { type: Boolean, default: false },
    showTyping: { type: Boolean, default: false },
    /** Quiet chats are marked as Done after so many days; 0 = never */
    autoDoneDays: { type: Number, default: 0 },
    /** A ticket that is open for so many hours is late; 0 = no alert */
    ticketHours: { type: Number, default: 0 },
    ticketUrgentHours: { type: Number, default: 4 },
    /** Not more than capMost offers in capDays days for one customer (lib/offer-cap.ts) */
    capOn: { type: Boolean, default: false },
    capMost: { type: Number, default: 3 },
    capDays: { type: Number, default: 7 },
    /** Daily summary on WhatsApp for the owner */
    dailyOn: { type: Boolean, default: false },
    dailyHour: { type: Number, default: 20 },
    /** The day it was sent last ("2026-12-25"), and why it was not */
    dailyLast: { type: String, default: "" },
    dailyNote: { type: String, default: "" },
    /** WhatsApp numbers with calling switched on (lib/calls.ts) */
    callNumbers: { type: [String], default: [] },
  },
  { timestamps: true },
);
dropOldModel("ChatOptions", ChatOptionsSchema);

export default mongoose.models.ChatOptions || mongoose.model("ChatOptions", ChatOptionsSchema);
