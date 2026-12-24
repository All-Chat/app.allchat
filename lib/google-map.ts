/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Google map pictures for the Create Ad page (Map Tiles API). Google only allows its places on a
 * Google map, so Google search is used only while these work too. The key stays on the server.
 */
const KEY = () => (process.env.GOOGLE_MAPS_API_KEY || "").trim();
const API = "https://tile.googleapis.com/v1";

let session: { key: string; token: string; until: number } | null = null;
let opening: Promise<string> | null = null;

async function openSession(): Promise<string> {
  const key = KEY();
  const r = await fetch(`${API}/createSession?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mapType: "roadmap", language: "en-US", region: "IN", scale: "scaleFactor2x", highDpi: true }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || !d.session) throw new Error(d?.error?.message || `Map Tiles API answered ${r.status}`);
  session = { key, token: d.session, until: Number(d.expiry) * 1000 - 3600_000 || Date.now() + 86400_000 };
  return d.session;
}

export async function mapSession(): Promise<string> {
  if (session && session.key === KEY() && session.until > Date.now()) return session.token;
  return (opening ||= openSession().finally(() => {
    opening = null;
  }));
}

async function ask(path: string, params: Record<string, string> = {}) {
  const q = new URLSearchParams({ ...params, session: await mapSession(), key: KEY() });
  const r = await fetch(`${path}?${q}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (r.status === 400 || r.status === 403) session = null; // open a new one next time
  return r;
}

export const mapTile = (z: number, x: number, y: number) => ask(`${API}/2dtiles/${z}/${x}/${y}`);

/** The "Map data ©…" line Google requires for the visible part of the map. */
export async function mapCredit(zoom: number, b: { north: number; south: number; east: number; west: number }): Promise<string> {
  const r = await ask("https://tile.googleapis.com/tile/v1/viewport", { zoom: String(zoom), north: String(b.north), south: String(b.south), east: String(b.east), west: String(b.west) });
  const d: any = await r.json().catch(() => ({}));
  return r.ok ? String(d.copyright || "") : "";
}
