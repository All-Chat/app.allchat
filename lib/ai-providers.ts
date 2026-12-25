/* eslint-disable @typescript-eslint/no-explicit-any */
// Replies from the user's own AI provider (OpenAI, Anthropic Claude or Google Gemini).
// The agent's business profile and knowledge base are given to the model, together with
// the user's own instructions (prompt). If the model can't answer, the agent's fallback message is sent.

import { withSources } from '@/lib/agent-sources';
import { connectDB } from '@/lib/mongodb';
import AiProvider from '@/models/AiProvider';
import { decryptSecret } from '@/lib/totp';
import type { AgentProfile } from '@/lib/ai-agent';
import { isAppBlocked } from './integration-access';

export type ProviderId = 'openai' | 'claude' | 'gemini';
export const PROVIDER_IDS: ProviderId[] = ['openai', 'claude', 'gemini'];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: 'OpenAI',
  claude: 'Anthropic Claude',
  gemini: 'Google Gemini',
};

/** The model's answer when the information isn't in the business details. */
export const NO_ANSWER = 'NO_ANSWER';

const TIMEOUT_MS = 25_000;

export interface ProviderConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export const keyHint = (key: string) => (key.length > 10 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '••••');

/** Instructions for the model: the user's own prompt, then the business information. */
export function buildSystemPrompt(agent: AgentProfile | null, customPrompt?: string): string {
  const parts: string[] = [];
  const name = agent?.businessName || agent?.name || 'our business';
  parts.push(
    customPrompt?.trim() ||
      `You are a helpful WhatsApp assistant for ${name}. Answer customer questions briefly and accurately.`,
  );

  if (agent) {
    const tone =
      agent.tone === 'friendly'
        ? 'Write in a warm, friendly way. A light emoji is fine.'
        : agent.tone === 'formal'
          ? 'Write in courteous, formal business language. No emojis.'
          : 'Write in a polite, clear, professional way. No emojis.';
    const lang = agent.language === 'hindi' ? 'Reply in Hindi.' : "Reply in the customer's language (English by default).";

    const profile = [
      agent.businessName && `Business name: ${agent.businessName}`,
      agent.phone && `Phone: ${agent.phone}`,
      agent.supportEmail && `Email: ${agent.supportEmail}`,
      agent.website && `Website: ${agent.website}`,
      agent.address && `Address: ${agent.address}`,
      agent.businessHours && `Business hours: ${agent.businessHours}`,
    ].filter(Boolean);

    parts.push(
      [
        'Rules:',
        `- ${tone}`,
        `- ${lang}`,
        '- Keep replies short and suitable for WhatsApp (a few sentences, no markdown headings).',
        '- Only use the business information below. Never invent prices, policies or facts.',
        `- If the answer is not in the information below, reply with exactly ${NO_ANSWER} and nothing else.`,
      ].join('\n'),
    );
    if (profile.length) parts.push(`Business profile:\n${profile.join('\n')}`);
    if (agent.details?.trim()) parts.push(`Knowledge base:\n${agent.details.trim().slice(0, 20000)}`);
  }
  return parts.join('\n\n');
}

async function postJson(url: string, headers: Record<string, string>, body: any) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.error?.type || data?.message || `HTTP ${res.status}`;
    const err = new Error(String(msg)) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Some models only accept their default temperature: retry once without it. */
async function withTemperatureRetry<T>(run: (useTemp: boolean) => Promise<T>): Promise<T> {
  try {
    return await run(true);
  } catch (e: any) {
    if (e?.status === 400 && /temperature/i.test(e.message || '')) return run(false);
    throw e;
  }
}

/** Send one message to the provider and return its text reply. Throws on API errors. */
export async function callProvider(cfg: ProviderConfig, system: string, userMessage: string): Promise<string> {
  const temperature = Math.min(1, Math.max(0, cfg.temperature ?? 0.4));
  const maxTokens = Math.min(4000, Math.max(50, Math.round(cfg.maxTokens ?? 400)));
  // "Thinking" models (GPT-5, o-series, Gemini 2.5+) spend part of the token allowance on
  // reasoning before they write. Give them extra room, or short limits return an empty reply.
  // The prompt still asks for a short WhatsApp reply, so replies don't get longer.
  const thinking =
    (cfg.provider === 'openai' && /^(gpt-5|o\d)/i.test(cfg.model)) ||
    (cfg.provider === 'gemini' && /gemini-(2\.5|[3-9])/i.test(cfg.model));
  const allowance = thinking ? maxTokens + 2000 : maxTokens;

  if (cfg.provider === 'openai') {
    const data = await withTemperatureRetry((useTemp) =>
      postJson(
        'https://api.openai.com/v1/chat/completions',
        { Authorization: `Bearer ${cfg.apiKey}` },
        {
          model: cfg.model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: userMessage },
          ],
          max_completion_tokens: allowance,
          ...(useTemp ? { temperature } : {}),
        },
      ),
    );
    return String(data?.choices?.[0]?.message?.content ?? '').trim();
  }

  if (cfg.provider === 'claude') {
    const data = await withTemperatureRetry((useTemp) =>
      postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
        {
          model: cfg.model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: 'user', content: userMessage }],
          ...(useTemp ? { temperature } : {}),
        },
      ),
    );
    return (Array.isArray(data?.content) ? data.content : [])
      .filter((b: any) => b?.type === 'text')
      .map((b: any) => b.text)
      .join('')
      .trim();
  }

  if (cfg.provider === 'gemini') {
    const data = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
      { 'x-goog-api-key': cfg.apiKey },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: userMessage }] }],
        generationConfig: { temperature, maxOutputTokens: allowance },
      },
    );
    return (data?.candidates?.[0]?.content?.parts || [])
      .map((p: any) => p?.text || '')
      .join('')
      .trim();
  }

  throw new Error('Unknown AI provider');
}

/** Reply for a customer message with the given provider, or null when the fallback message should be sent. */
export async function providerReply(cfg: ProviderConfig, agent: AgentProfile | null, userMessage: string): Promise<string | null> {
  const text = await callProvider(cfg, buildSystemPrompt(await withSources(agent, userMessage, 'ai'), cfg.systemPrompt), userMessage);
  if (!text || text.replace(/[.\s]/g, '').toUpperCase() === NO_ANSWER) return null;
  return text;
}

/** The user's connected and enabled provider, with its key decrypted, or null. */
export async function getEnabledProvider(userId: any): Promise<ProviderConfig | null> {
  if (!userId) return null;
  await connectDB();
  const doc: any = await AiProvider.findOne({ userId, enabled: true }).lean();
  if (!doc) return null;
  // Blocked by the admin: the built-in AI replies instead.
  if (await isAppBlocked(String(userId), doc.provider)) return null;
  try {
    return {
      provider: doc.provider,
      apiKey: decryptSecret(doc.apiKeyEnc),
      model: doc.model,
      systemPrompt: doc.systemPrompt,
      temperature: doc.temperature,
      maxTokens: doc.maxTokens,
    };
  } catch (e) {
    console.error('[AI Provider] Could not read the saved API key:', e);
    return null;
  }
}

/** A short, safe error message for the dashboard. */
export function providerErrorMessage(e: any): string {
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'The AI provider took too long to reply.';
  if (e?.status === 401 || e?.status === 403 || /api key not valid|invalid.*api.?key|incorrect api key/i.test(e?.message || ''))
    return 'The API key was rejected. Please check it and try again.';
  if (e?.status === 404) return 'That model was not found for this key. Check the model name.';
  if (e?.status === 429) return 'The provider says you are over your rate limit or out of credit.';
  return `The AI provider returned an error: ${String(e?.message || 'unknown error').slice(0, 200)}`;
}
