// models/Agent.js
import mongoose from 'mongoose';
import { dropOldModel } from "../lib/fresh-model";

const AgentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tenantId: { type: mongoose.Schema.Types.Mixed, default: null },
  name: { type: String, required: true, trim: true },
  details: { type: String, required: true },
  language: { type: String, enum: ['english', 'hindi'], default: 'english' },
  fallbackMessage: { type: String, required: true },
  supportEmail: { type: String, required: true, trim: true },

  // Business profile ("normal info") the agent can answer from directly.
  businessName: { type: String, default: '', trim: true },
  website: { type: String, default: '', trim: true },
  phone: { type: String, default: '', trim: true },
  address: { type: String, default: '', trim: true },
  businessHours: { type: String, default: '', trim: true },

  // How the agent writes.
  tone: { type: String, enum: ['professional', 'friendly', 'formal'], default: 'professional' },
  greeting: { type: String, default: '', trim: true },

  // Where it answers. Facebook and Instagram are off until the user turns them on.
  channels: {
    whatsapp: { type: Boolean, default: true },
    facebook: { type: Boolean, default: false },
    instagram: { type: Boolean, default: false },
  },
  // The user's own prompt: how the agent should behave
  instructions: { type: String, default: '', trim: true },
  // Listen to voice notes (uses AI tokens)
  voiceNotes: { type: Boolean, default: false },

  active: { type: Boolean, default: false }, // only one can be true per user
  createdAt: { type: Date, default: Date.now }
});

dropOldModel('Agent', AgentSchema);

export default mongoose.models.Agent || mongoose.model('Agent', AgentSchema);
