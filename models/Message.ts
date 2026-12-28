import mongoose, { Schema, Document } from "mongoose";

export interface IMessage extends Document {
  userId: mongoose.Types.ObjectId;
  phone: string;
  text: string;
  direction: "in" | "out";
  messageType: "text" | "image" | "video" | "document" | "audio" | "sticker" | "template" | "interactive";
  mediaUrl?: string;
  contactName?: string;
  profilePicUrl?: string;
  whatsappMessageId?: string;
  metaMessageId?: string;       
  status?: "sent" | "delivered" | "read" | "failed" | "invalid" | "undelivered"; 
  templateName?: string;
  templateHeaderType?: "text" | "image" | "video" | "document" | "none";
  templateHeaderText?: string;
  templateBodyText?: string;
  templateFooter?: string;
  templateButtons?: string;
  error?: string | null;
  errorCode?: number | null;
  templateLanguage?: string;
  templateVariables?: string[];
  
  // ✅ THE MISSING FIELDS ADDED HERE
  whatsappPhoneNumberId?: string;  
  fromPhone?: string;              
  senderNumber?: string;           

  // ✅ ADDED: source field to distinguish test messages from campaign messages
  source?: string;  // "test" for test messages, null for campaign/workflow messages

  /** WhatsApp id of the message this one answers */
  replyToId?: string;
  /** The emoji the customer put on it, and ours */
  reactionIn?: string;
  reactionOut?: string;

  /** The person who sent it from Live Chat (user id); empty for campaigns, workflows and the AI Agent */
  sentBy?: string;

  createdAt: Date;
  updatedAt: Date;
}

const MessageSchema = new Schema<IMessage>(
  {
    userId: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: "User", 
      required: true 
    },
    phone: { 
      type: String, 
      required: true 
    },
    text: { type: String, default: "" },
    direction: { type: String, enum: ["in", "out"], required: true },
    messageType: {
      type: String,
      enum: ["text", "image", "video", "document", "audio", "sticker", "template", "interactive"],
      default: "text",
    },
    mediaUrl: { type: String, default: null },
    contactName: { type: String, default: null },
    profilePicUrl: { type: String, default: null },
    whatsappMessageId: { type: String, default: null },
    metaMessageId: { type: String, default: null }, 
    status: { 
      type: String, 
      enum: ["sent", "delivered", "read", "failed", "invalid", "undelivered"], 
      default: "sent" 
    },
    templateName: { type: String, default: null },
    templateHeaderType: { type: String, default: null },
    templateHeaderText: { type: String, default: null },
    templateBodyText: { type: String, default: null },
    templateFooter: { type: String, default: null },
    templateButtons: { type: String, default: null },
    templateLanguage: { type: String, default: null },
    /** What was filled in {{1}}, {{2}}… (not saved for OTP templates) */
    templateVariables: { type: [String], default: undefined },
    
    // ✅ ADDED TO SCHEMA BODY
    whatsappPhoneNumberId: { type: String, default: null },
    fromPhone: { type: String, default: null },
    senderNumber: { type: String, default: null },
    
    // ✅ ADDED: source field
    source: { type: String, default: null },

    replyToId: { type: String, default: undefined },
    reactionIn: { type: String, default: undefined },
    reactionOut: { type: String, default: undefined },

    // Who sent it from Live Chat, for the Team Report (lib/team-report.ts)
    sentBy: { type: String, default: undefined },

    // Delivery failure reason reported by Meta in the status webhook.
    error: { type: String, default: null },
    errorCode: { type: Number, default: null },
  },
  { timestamps: true }
);

// ─── Indexes ───
MessageSchema.index({ whatsappMessageId: 1 }, { sparse: true });
MessageSchema.index({ metaMessageId: 1 }, { sparse: true });
MessageSchema.index({ whatsappPhoneNumberId: 1 }, { sparse: true });
// The file someone downloads in Live Chat
MessageSchema.index({ mediaUrl: 1 }, { partialFilterExpression: { mediaUrl: { $gt: "" } } });
// Daily message limit: sends of one number in the last 24 hours
MessageSchema.index({ whatsappPhoneNumberId: 1, createdAt: -1 });

// Primary query index
MessageSchema.index({ userId: 1, phone: 1, createdAt: -1 });

// Chat list: the last message time of every chat, answered from the index alone (lib/chat-list.ts)
MessageSchema.index({ userId: 1, direction: 1, phone: 1, whatsappPhoneNumberId: 1, createdAt: -1 });

// Secondary index
MessageSchema.index({ userId: 1, createdAt: -1 });

// ✅ ADDED: Index for source field — speeds up test message queries
MessageSchema.index({ userId: 1, source: 1, createdAt: -1 });

// Team Report: replies sent by a person. Partial, so campaign messages cost nothing.
MessageSchema.index({ userId: 1, createdAt: -1, sentBy: 1 }, { name: "team_report", partialFilterExpression: { sentBy: { $gt: "" } } });

// Recompile if a long-running process cached the model before `error` existed.
if (mongoose.models.Message && !mongoose.models.Message.schema.path("replyToId")) {
  mongoose.deleteModel("Message");
}

export default mongoose.models.Message || mongoose.model<IMessage>("Message", MessageSchema);
