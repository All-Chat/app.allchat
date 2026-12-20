/* eslint-disable @typescript-eslint/no-explicit-any */
/** "EAABwz...ZD1234" -> "EAAB••••1234". Never send real tokens to the browser. */
export function maskToken(t: unknown): string {
  const s = typeof t === "string" ? t : "";
  if (!s) return "";
  return s.length <= 10 ? "••••••" : `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

/** A WhatsApp number object safe to send to the browser (token masked). */
export function publicNumber<T extends Record<string, any>>(n: T): T {
  const plain: any = typeof (n as any)?.toObject === "function" ? (n as any).toObject() : { ...n };
  if ("whatsappAccessToken" in plain) plain.whatsappAccessToken = maskToken(plain.whatsappAccessToken);
  return plain;
}
