/* eslint-disable @typescript-eslint/no-explicit-any */
/** Locations and contact cards are saved as text ("Location: 30.1,76.2" / "Contact: Name\n+91…") and shown as a card. Safe for the browser. */
export function sharedContactText(msg: any): string {
  const c = msg?.contacts?.[0];
  const phone = String(c?.phones?.[0]?.wa_id || c?.phones?.[0]?.phone || "").replace(/\D/g, "");
  const name = c?.name?.formatted_name || "Contact";
  return phone ? `Contact: ${name}\n+${phone}` : name;
}

export type Shared = { type: "location"; lat: string; lng: string; name: string; address: string } | { type: "contact"; name: string; phone: string };

export function readShared(text: unknown): Shared | null {
  const [head, ...rest] = String(text ?? "").split("\n");
  const at = /^Location: (-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(head);
  if (at) return { type: "location", lat: at[1], lng: at[2], name: rest[0] || "", address: rest[1] || "" };
  const who = /^Contact: (.+)$/.exec(head);
  if (who && rest.length === 1 && /^\+\d{7,15}$/.test(rest[0])) return { type: "contact", name: who[1], phone: rest[0].slice(1) };
  return null;
}
