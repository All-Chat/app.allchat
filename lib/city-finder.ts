/** Finds the city in what someone typed, even when it is misspelled. City list: lib/data/cities.tsv (GeoNames). */
import { promises as fs } from "fs";
import path from "path";
import { sound, typos, words } from "@/lib/fuzzy";

export type City = { name: string; lat: number; lng: number; country: string; state: string; population: number };
type Name = { text: string; sound: string; city: City; other: boolean };

let loading: Promise<{ names: Name[]; exact: Map<string, City[]>; states: Set<string> }> | null = null;
function load() {
  return (loading ||= (async () => {
    const raw = await fs.readFile(path.join(process.cwd(), "lib", "data", "cities.tsv"), "utf8");
    const names: Name[] = [];
    const exact = new Map<string, City[]>();
    const states = new Set<string>();
    for (const line of raw.split("\n")) {
      if (!line || line[0] === "#") continue;
      const [name, other, lat, lng, country, state, pop] = line.split("\t");
      const city: City = { name, lat: Number(lat), lng: Number(lng), country, state, population: Number(pop) };
      for (const n of new Set([name, ...other.split("|")].map((x) => words(x).join(" ")))) {
        if (!n) continue;
        names.push({ text: n, sound: sound(n), city, other: n !== words(name).join(" ") });
        const list = exact.get(n);
        if (list) list.push(city);
        else exact.set(n, [city]);
      }
      if (state) states.add(`${country}:${words(state).join(" ")}`);
    }
    return { names, exact, states };
  })().catch((e) => {
    loading = null;
    throw e;
  }));
}

/** Cities that match a text, best first. */
async function match(text: string, country: string): Promise<{ city: City; score: number }[]> {
  const { names, exact } = await load();
  const best = new Map<City, number>();
  for (const c of exact.get(text) || []) best.set(c, c.country === country ? 1 : 0.8);
  if (![...best.values()].includes(1) && text.length >= 5) {
    const s = sound(text);
    const max = text.length >= 8 ? 2 : 1;
    for (const n of names) {
      // Other names (Bangalore, Gurgaon) of small towns would match too much
      if (n.city.country !== country || (n.other && n.city.population < 300_000)) continue;
      if (s[0] !== n.sound[0]) continue;
      const d = typos(text, n.text, 2);
      if (d > (n.sound === s ? 2 : max)) continue;
      const score = 0.95 - (0.6 * d) / text.length;
      if (score > (best.get(n.city) || 0)) best.set(n.city, score);
    }
  }
  // Between near-equal spellings the bigger city wins
  const rank = (x: { city: City; score: number }) => x.score + Math.log10(x.city.population + 10) * 0.04;
  return [...best].map(([city, score]) => ({ city, score })).sort((a, b) => rank(b) - rank(a));
}

/** sure: the city was typed exactly */
export type Split = { city: City; rest: string[]; score: number; sure: boolean };

/** "tata motr ambla" → Ambala + ["tata", "motr"]. Several guesses, best first. */
export async function splitCity(tokens: string[], country: string): Promise<Split[]> {
  const { states, exact } = await load();
  let t = tokens;
  let state = "";
  if (t.length > 2 && ["india", "bharat"].includes(t[t.length - 1])) t = t.slice(0, -1);
  for (const n of [2, 1]) {
    const tail = t.slice(-n).join(" ");
    // Delhi and Chandigarh are states and cities: keep those
    if (t.length > n + 1 && states.has(`${country}:${tail}`) && !exact.get(tail)?.some((c) => c.country === country)) {
      state = tail;
      t = t.slice(0, -n);
      break;
    }
  }
  const found: Split[] = [];
  for (let n = Math.min(3, t.length - 1); n >= 1; n--) {
    for (let i = 0; i + n <= t.length; i++) {
      const atEdge = i + n === t.length ? 1 : i === 0 ? 0.93 : 0.85;
      const rest = [...t.slice(0, i), ...t.slice(i + n)];
      for (const m of (await match(t.slice(i, i + n).join(" "), country)).slice(0, 4)) {
        const inState = state && words(m.city.state).join(" ") === state ? 0.2 : 0;
        found.push({ city: m.city, rest, sure: m.score === 1, score: m.score * atEdge + n * 0.03 + inState + Math.log10(m.city.population + 10) * 0.02 });
      }
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3);
}

/** The biggest city with exactly this name. */
export async function exactCity(text: string): Promise<City | null> {
  const list = (await load()).exact.get(words(text).join(" ")) || [];
  return [...list].sort((a, b) => b.population - a.population)[0] || null;
}

/** Correct spelling of a city typed on its own ("chandigar" → "Chandigarh"). */
export async function correctCity(text: string, country: string): Promise<City | null> {
  return (await match(words(text).join(" "), country))[0]?.city || null;
}
