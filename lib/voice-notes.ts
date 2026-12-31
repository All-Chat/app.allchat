/* eslint-disable @typescript-eslint/no-explicit-any */
/** Turns a customer's voice note into text (AI Agent page). It uses the AI tokens of the account. */
import { askAi } from "@/lib/ai";
import { VOICE_TIMES } from "@/lib/ai-token-price";
import { checkLimit, incrementUsage } from "@/lib/limits";

const MAX_BYTES = 16 * 1024 * 1024;
const TIMEOUT_MS = 45_000;

/** What was said, or "" when it can't be understood. */
export async function transcribe(userId: string, sound: Buffer, mimeType: string): Promise<string> {
  if (!sound.length || sound.length > MAX_BYTES) return "";
  if (!(await checkLimit(userId, "aiVoiceNotes")).allowed) return "";
  incrementUsage(userId, "aiVoiceNotes").catch(() => {});
  const type = (mimeType || "audio/ogg").split(";")[0].trim().replace(/^video\/mp4$/, "audio/mp4");
  try {
    return await askAi(userId, {
      text: "Write down exactly what is said in this voice note, in the language spoken. Only the words, nothing else. If nothing is said, answer with an empty text.",
      sound: { mimeType: type, data: sound.toString("base64") },
      maxTokens: 4000,
      timeoutMs: TIMEOUT_MS,
      times: VOICE_TIMES,
    });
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
