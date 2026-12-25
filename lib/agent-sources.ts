/* eslint-disable @typescript-eslint/no-explicit-any */
/** What an AI Agent learned from PDF files and websites, added to its knowledge base when it answers. */
import mongoose from "mongoose";
import AgentSource from "@/models/AgentSource";
import { keyWords } from "@/lib/chat-help";
import { isHinglish, toHindiLetters } from "@/lib/languages";

export const MOST_TEXT = 60_000;
export const MOST_SOURCES = 10;

/** Pieces of about 600 letters, cut between lines, with an empty line in between: that is how the agent reads its knowledge. */
export function pieces(text: string, size = 600): string[] {
  const out: string[] = [];
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    let buf = "";
    for (const raw of block.split("\n").flatMap((l) => (l.length > size ? l.match(new RegExp(`[\\s\\S]{1,${size}}(?=\\s|$)|[\\s\\S]{1,${size}}`, "g"))! : [l]))) {
      const line = raw.trim();
      if (!line) continue;
      if (buf && buf.length + line.length > size) {
        out.push(buf);
        buf = "";
      }
      buf += (buf ? "\n" : "") + line;
    }
    if (buf) out.push(buf);
  }
  return out;
}

export async function readPdf(data: Uint8Array): Promise<{ pages: number; text: string }> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  let doc;
  try {
    doc = await getDocumentProxy(data);
  } catch (e) {
    throw new Error(/password/i.test(String((e as Error)?.message)) ? "This PDF is locked with a password. Please save it without a password first." : "This file could not be read as a PDF.");
  }
  try {
    const { totalPages, text } = await extractText(doc, { mergePages: false });
    const all = text.map((t) => t.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n\n");
    if (all.replace(/\s/g, "").length < 30) throw new Error("There is no text in this PDF, only pictures of pages (for example a scan). Please use a PDF where you can select the text.");
    return { pages: totalPages, text: all };
  } finally {
    await (doc as any).destroy?.();
  }
}

/** The parts that fit the question best, in their old order, up to `most` letters. The user's own text goes first. */
export function bestParts(own: string, learned: string[], question: string, most: number): string {
  const all = [...pieces(own).map((text) => ({ text, own: true })), ...learned.flatMap((t) => pieces(t)).map((text) => ({ text, own: false }))];
  const ask = keyWords(isHinglish(question) ? `${question} ${toHindiLetters(question)}` : question);
  const ranked = all.map((p, i) => { const w = keyWords(p.text); return { i, p, score: ask.filter((q) => w.includes(q)).length + (p.own ? 0.5 : 0) }; }).sort((a, b) => b.score - a.score || a.i - b.i);
  const take = new Set<number>();
  let size = 0;
  for (const r of ranked) {
    if (size + r.p.text.length > most) continue;
    take.add(r.i);
    size += r.p.text.length + 2;
  }
  return all.filter((_, i) => take.has(i)).map((p) => p.text).join("\n\n");
}

/**
 * The agent with everything it learned in `details`. A connected AI gets up to 20,000 letters. The built-in answers read
 * up to 40,000 letters once and remember them; with more, they only read the best parts for this question.
 */
export async function withSources<T extends { _id?: any; userId?: any; details?: string; sourcesFrom?: string } | null>(agent: T, question: string, kind: "ai" | "own"): Promise<T> {
  const id = String(agent?.sourcesFrom || agent?._id || "");
  if (!agent || !agent.userId || !mongoose.isValidObjectId(id)) return agent;
  let rows: any[];
  try {
    rows = await AgentSource.find({ agentId: id, userId: agent.userId }).sort({ createdAt: 1 }).select("text").lean();
  } catch (e) {
    console.warn("[AI Agent] sources:", (e as Error)?.message);
    return agent;
  }
  if (!rows.length) return agent;
  const own = String(agent.details || ""), learned = rows.map((r) => String(r.text));
  const total = own.length + learned.reduce((s, t) => s + t.length, 0);
  const all = () => [own, ...learned.map((t) => pieces(t).join("\n\n"))].join("\n\n");
  const details = total <= (kind === "ai" ? 19_000 : 40_000) ? all() : bestParts(own, learned, question, kind === "ai" ? 19_000 : 9_000);
  return { ...agent, details };
}
