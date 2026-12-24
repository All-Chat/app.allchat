/* eslint-disable @typescript-eslint/no-explicit-any */
/** Turns a customer's voice note into text with the account's own OpenAI or Gemini key (AI Agent page). */
import AiProvider from "@/models/AiProvider";
import { isAppBlocked } from "@/lib/integration-access";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { decryptSecret } from "@/lib/totp";

const MAX_BYTES = 16 * 1024 * 1024;
const TIMEOUT_MS = 45_000;

/** The account's key that can listen: the provider in use first. Claude can't listen to sound. */
async function listener(userId: string): Promise<{ provider: "openai" | "gemini"; apiKey: string; model: string } | null> {
  const rows: any[] = await AiProvider.find({ userId, provider: { $in: ["openai", "gemini"] } }).sort({ enabled: -1, updatedAt: -1 }).lean();
  for (const r of rows) {
    if (await isAppBlocked(userId, r.provider)) continue;
    try {
      return { provider: r.provider, apiKey: decryptSecret(r.apiKeyEnc), model: r.model };
    } catch {
      /* the saved key can't be read: try the other one */
    }
  }
  return null;
}

async function openAi(key: string, model: string, sound: Buffer, type: string) {
  const ext = /mp4|m4a|aac/.test(type) ? "m4a" : /mpeg|mp3/.test(type) ? "mp3" : /wav/.test(type) ? "wav" : /webm/.test(type) ? "webm" : "ogg";
  const form = new FormData();
  form.append("model", model);
  form.append("file", new Blob([new Uint8Array(sound)], { type }), `voice.${ext}`);
  return fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

/** What was said, or "" when it can't be understood. */
export async function transcribe(userId: string, sound: Buffer, mimeType: string): Promise<string> {
  if (!sound.length || sound.length > MAX_BYTES) return "";
  const by = await listener(userId);
  if (!by || !(await checkLimit(userId, "aiVoiceNotes")).allowed) return "";
  incrementUsage(userId, "aiVoiceNotes").catch(() => {});
  const type = (mimeType || "audio/ogg").split(";")[0].trim().replace(/^video\/mp4$/, "audio/mp4");
  try {
    if (by.provider === "openai") {
      let r = await openAi(by.apiKey, "gpt-4o-mini-transcribe", sound, type);
      // Older keys and some file kinds only work with Whisper
      if ([400, 403, 404].includes(r.status)) r = await openAi(by.apiKey, "whisper-1", sound, type);
      const d: any = await r.json();
      if (!r.ok) throw new Error(d?.error?.message || `OpenAI error ${r.status}`);
      return String(d.text || "").trim();
    }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(by.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": by.apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Write down exactly what is said in this voice note, in the language spoken. Only the words, nothing else. If nothing is said, answer with an empty text." }, { inlineData: { mimeType: type, data: sound.toString("base64") } }] }],
        generationConfig: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const d: any = await r.json();
    if (!r.ok) throw new Error(d?.error?.message || `Gemini error ${r.status}`);
    return (d.candidates?.[0]?.content?.parts || []).map((p: any) => p?.text || "").join("").trim();
  } catch (e: any) {
    console.error("[voice note] not understood:", e?.message);
    return "";
  }
}

async function download(url: string, headers: Record<string, string> = {}): Promise<{ sound: Buffer; type: string } | null> {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!r.ok || Number(r.headers.get("content-length") || 0) > MAX_BYTES) return null;
  return { sound: Buffer.from(await r.arrayBuffer()), type: r.headers.get("content-type") || "" };
}

/** A voice note a customer sent on WhatsApp. */
export async function whatsAppVoiceText(userId: string, mediaId: string, token: string): Promise<string> {
  try {
    const headers = { Authorization: `Bearer ${token}` };
    const m: any = await (await fetch(`https://graph.facebook.com/v24.0/${mediaId}`, { headers, signal: AbortSignal.timeout(10_000) })).json();
    const file = m?.url ? await download(m.url, headers) : null;
    return file ? await transcribe(userId, file.sound, m.mime_type || file.type) : "";
  } catch (e: any) {
    console.error("[voice note] not loaded:", e?.message);
    return "";
  }
}

/** A voice note from Messenger or Instagram. The address comes in Meta's signed event. */
export async function socialVoiceText(userId: string, url: string): Promise<string> {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !/(^|\.)(fbsbx\.com|fbcdn\.net|cdninstagram\.com|facebook\.com)$/.test(u.hostname)) return "";
    const file = await download(url);
    return file ? await transcribe(userId, file.sound, file.type) : "";
  } catch (e: any) {
    console.error("[voice note] not loaded:", e?.message);
    return "";
  }
}
