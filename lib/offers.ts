/* eslint-disable @typescript-eslint/no-explicit-any */
/** Limited-time offer templates: a countdown, a code to copy and a link. Safe for the browser and the workers. */
export type Offer = {
  text: string; code: string; url: string; buttonText: string; body: string;
  /** Ends on a day, or so many hours after each message is sent */
  endsAt?: string; hours?: number;
  media?: { type: "image" | "video"; link: string };
};

export const offerEnd = (o: Pick<Offer, "endsAt" | "hours">, now = Date.now()) => (o.hours ? now + o.hours * 3600_000 : new Date(o.endsAt || 0).getTime());

/** What WhatsApp needs with every message. The order and the button numbers are fixed by Meta: code first, then the link. */
export function offerComponents(o: Offer, bodyVariables: string[]): any[] {
  return [
    ...(o.media ? [{ type: "header", parameters: [{ type: o.media.type, [o.media.type]: { link: o.media.link } }] }] : []),
    ...(bodyVariables.length ? [{ type: "body", parameters: bodyVariables.map((text) => ({ type: "text", text: String(text) })) }] : []),
    { type: "limited_time_offer", parameters: [{ type: "limited_time_offer", limited_time_offer: { expiration_time_ms: offerEnd(o) } }] },
    { type: "button", sub_type: "copy_code", index: 0, parameters: [{ type: "coupon_code", coupon_code: o.code }] },
  ];
}

/** Why this offer can't be sent any more, or null. */
export function offerOver(components: any[] | undefined): string | null {
  const c = (components || []).find((x) => x?.type === "limited_time_offer");
  if (!c) return null;
  const end = Number(c.parameters?.[0]?.limited_time_offer?.expiration_time_ms);
  return end > Date.now() ? null : "This offer has ended, so the message was not sent. Make a new offer template with a later date.";
}

export const isOffer = (components: any[] | undefined) => !!components?.some((c) => c?.type === "limited_time_offer");

/** Checks what was typed. Returns the offer, or what is wrong. Limits are Meta's. */
export function cleanOffer(raw: any): Omit<Offer, "media"> | string {
  const t = (v: unknown) => String(v ?? "").trim();
  const o = { text: t(raw?.text), code: t(raw?.code), url: t(raw?.url), buttonText: t(raw?.buttonText), body: t(raw?.body) };
  if (!o.text || o.text.length > 16) return "Write a short offer title, up to 16 letters.";
  if (!o.body || o.body.length > 600) return "Write the message, up to 600 letters.";
  if (!/^[A-Za-z0-9]{1,15}$/.test(o.code)) return "Enter the offer code, up to 15 letters and numbers without spaces.";
  if (!/^https?:\/\/[^\s{}]+\.[^\s{}]+$/i.test(o.url) || o.url.length > 2000) return "Enter the full link of the offer, like https://example.com/offer.";
  if (!o.buttonText || o.buttonText.length > 25) return "Write the text of the link button, up to 25 letters.";
  const vars = [...new Set((o.body.match(/\{\{\s*\d+\s*\}\}/g) || []).map((m) => Number(m.replace(/\D/g, ""))))].sort((a, b) => a - b);
  if (vars.some((n, i) => n !== i + 1)) return "Number the boxes in the message {{1}}, {{2}} and so on, without a gap.";
  const hours = Number(raw?.hours);
  if (raw?.hours) return Number.isInteger(hours) && hours >= 1 && hours <= 720 ? { ...o, hours } : "Enter how many hours the offer lasts, from 1 to 720.";
  const end = new Date(raw?.endsAt || "");
  if (isNaN(end.getTime()) || end.getTime() < Date.now() + 3600_000) return "Choose when the offer ends. It must be at least 1 hour from now.";
  return { ...o, endsAt: end.toISOString() };
}
