// A user's own AI provider (OpenAI, Claude or Gemini) for the WhatsApp AI Agent.
// The API key is stored encrypted and is never sent back to the browser.
import mongoose from 'mongoose';

const AiProviderSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: { type: String, enum: ['openai', 'claude', 'gemini'], required: true },
    apiKeyEnc: { type: String, required: true },
    keyHint: { type: String, default: '' }, // e.g. "sk-…a1B2", shown in the UI
    model: { type: String, required: true, trim: true },
    systemPrompt: { type: String, default: '' },
    temperature: { type: Number, default: 0.4, min: 0, max: 1 },
    maxTokens: { type: Number, default: 400, min: 50, max: 4000 },
    enabled: { type: Boolean, default: false }, // only one provider is used at a time per user
    lastTestedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

AiProviderSchema.index({ userId: 1, provider: 1 }, { unique: true });

export default mongoose.models.AiProvider || mongoose.model('AiProvider', AiProviderSchema);
