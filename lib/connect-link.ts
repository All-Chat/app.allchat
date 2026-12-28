/** The link to the page "Connect with Meta" for one account (REST API, POST /connect-link). It can only connect a number to that account, nothing else. */
import { decode, encode, type JWT } from "next-auth/jwt";

export const LINK_DAYS = 7;
// Another secret than the login, so that a link can never be used as a login or the other way round
const secret = () => `connect-link:${process.env.NEXTAUTH_SECRET}`;

export const makeConnectToken = (userId: string, back: string, days = LINK_DAYS) => encode({ token: { connect: userId, back } as unknown as JWT, secret: secret(), maxAge: days * 86400 });

export async function readConnectToken(token: string): Promise<{ userId: string; back: string } | null> {
  const t = token ? await decode({ token, secret: secret() }).catch(() => null) : null;
  return t && typeof t.connect === "string" ? { userId: t.connect, back: String(t.back || "") } : null;
}
/** Where to go afterwards: only a real https address, or "" */
export function backAddress(v: unknown): string {
  try { const u = new URL(String(v)); return u.protocol === "https:" && u.href.length <= 500 ? u.href : ""; } catch { return ""; }
}
