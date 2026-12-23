/** Text matching that forgives spelling mistakes ("tata motr ambla" = "Tata Motors Ambala"). */

export const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, (m) => (/[\u0300-\u036f]/.test(m) ? "" : m))
    .toLowerCase()
    .replace(/['’`.]/g, "")
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean);

/** Rough sound of a word, so "mahendra" / "mahindra" and "shri" / "sri" come close. */
export function sound(w: string) {
  return w
    .replace(/ph/g, "f")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/ck/g, "k")
    .replace(/c(?!h)/g, "k")
    .replace(/([bcdgkst])h/g, "$1")
    .replace(/[vw]/g, "v")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/q/g, "k")
    .replace(/(.)\1+/g, "$1");
}

/** Number of typing mistakes between two words (a swapped pair counts once); stops counting above `max`. */
export function typos(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

const allowed = (len: number) => (len <= 3 ? 0 : len <= 5 ? 1 : len <= 8 ? 2 : 3);

/** 0 = different, 1 = the same word. `qs` / `ts` are the words' sounds. */
export function similar(q: string, qs: string, t: string, ts: string) {
  if (q === t) return 1;
  if (/^\d+$/.test(q)) return 0;
  if (q.length > 2 && qs === ts) return 0.95;
  if (q.length >= 3 && t.startsWith(q)) return 0.9;
  const max = allowed(q.length);
  if (!max) return 0;
  const d = Math.min(typos(q, t, max), typos(qs, ts, max));
  if (d > max) return 0;
  const s = 1 - (0.75 * d) / Math.max(q.length, t.length) - (q[0] === t[0] || qs[0] === ts[0] ? 0 : 0.1);
  return s >= 0.7 ? s : 0;
}
