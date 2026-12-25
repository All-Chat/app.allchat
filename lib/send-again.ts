/** Who can get a campaign again. Safe for the browser. */
export type AgainGroup = "failed" | "unread" | "noreply";
export const AGAIN: { id: AgainGroup; label: string; hint: string }[] = [
  { id: "failed", label: "Did not get it", hint: "The message was not delivered. People who are not on WhatsApp are left out." },
  { id: "unread", label: "Did not read it", hint: "It was sent, but not opened. Some people switch off the blue ticks." },
  { id: "noreply", label: "Read it, but did not answer", hint: "They opened the message and wrote nothing." },
];

export function againGroup(r: { status?: string; error?: string | null; repliedAt?: unknown; replies?: unknown[] }): AgainGroup | null {
  const s = String(r.status || "").toLowerCase();
  if (s === "replied" || r.repliedAt || r.replies?.length) return null;
  // Sending again can't help: no WhatsApp, or the person opted out
  if (s === "failed" || s === "undelivered") return /131026|131050|not (?:a |on )?whatsapp|not registered|incapable|opted.?out|already got \d+ offers|stopped marketing/i.test(String(r.error || "")) ? null : "failed";
  if (s === "sent" || s === "delivered") return "unread";
  return s === "read" ? "noreply" : null;
}
