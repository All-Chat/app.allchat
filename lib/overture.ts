/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Businesses, shops and landmarks from Overture Maps (free and open; data from Meta, Microsoft, Foursquare and others).
 * The worldwide list is a set of large files. Only the small part around a city is downloaded, once per release,
 * and kept in storage/places-cache. What people type never leaves this server.
 */
import { promises as fs } from "fs";
import path from "path";
import { promisify } from "util";
import { gunzip, gzip } from "zlib";
import { parquetMetadataAsync, parquetReadObjects, type FileMetaData } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { similar, sound, words } from "@/lib/fuzzy";

const BASE = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/";
const DIR = path.join(process.cwd(), "storage", "places-cache");
const COLUMNS = ["bbox", "names", "addresses", "confidence", "basic_category", "brand", "operating_status"];
/** Releases stay online for about 60 days, so look for a new one every week. */
const RECHECK_MS = 7 * 24 * 3600 * 1000;
const MAX_PLACES_IN_MEMORY = 400_000;

type FileRef = { key: string; size: number };
/** One block of a file: file number, first row, rows, west, south, east, north */
type Block = [number, number, number, number, number, number, number];
type Index = { release: string; checkedAt: number; files: FileRef[]; blocks: Block[] };
export type OverturePlace = { name: string; address: string; country: string; lat: number; lng: number; confidence: number };
type Area = { places: OverturePlace[]; vocab: { word: string; sound: string; refs: Uint32Array }[]; nameWords: Uint8Array };

// ------------------------------ Download ------------------------------

async function getRange(f: FileRef, from: number, to: number) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(BASE + f.key, { headers: { Range: `bytes=${from}-${to - 1}` }, cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (r.status !== 206) throw new Error(`HTTP ${r.status}`);
      return await r.arrayBuffer();
    } catch (e) {
      if (i >= 2) throw e;
    }
  }
}
const remote = (f: FileRef) => ({ byteLength: f.size, slice: (a: number, b?: number) => getRange(f, a < 0 ? f.size + a : a, b ?? f.size) });

async function runAll<T>(jobs: T[], limit: number, work: (job: T) => Promise<void>) {
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let j = queue.shift(); j !== undefined; j = queue.shift()) await work(j);
    })
  );
}

async function save(file: string, data: string | Buffer) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}

const listing = async (query: string) => {
  const r = await fetch(`${BASE}?list-type=2&${query}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
};

async function buildIndex(old: Index | null): Promise<Index> {
  const releases = [...(await listing("delimiter=/&prefix=release/")).matchAll(/<Prefix>release\/([\d.-]+)\/<\/Prefix>/g)].map((m) => m[1]).sort();
  const release = releases[releases.length - 1];
  if (!release) throw new Error("no release found");
  if (old?.release === release) return { ...old, checkedAt: Date.now() };
  const xml = await listing(`prefix=${encodeURIComponent(`release/${release}/theme=places/type=place/`)}`);
  const files = [...xml.matchAll(/<Key>([^<]+\.parquet)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>/g)].map((m) => ({ key: m[1], size: Number(m[2]) }));
  if (!files.length) throw new Error("no place files found");
  const blocks: Block[] = [];
  await runAll(
    files.map((_, i) => i),
    4,
    async (i) => {
      const meta = await parquetMetadataAsync(remote(files[i]), { initialFetchSize: 1 << 22 });
      let row = 0;
      for (const g of meta.row_groups) {
        const stat = (n: string) => g.columns.find((c) => c.meta_data?.path_in_schema.join(".") === n)?.meta_data?.statistics;
        const [w, s, e, n] = [stat("bbox.xmin")?.min_value, stat("bbox.ymin")?.min_value, stat("bbox.xmax")?.max_value, stat("bbox.ymax")?.max_value].map(Number);
        const rows = Number(g.num_rows);
        blocks.push([i, row, rows, w, s, e, n]);
        row += rows;
      }
    }
  );
  return { release, checkedAt: Date.now(), files, blocks };
}

let index: Index | null = null;
let indexing: Promise<Index> | null = null;
async function getIndex(): Promise<Index> {
  if (!index) {
    try {
      index = JSON.parse(await fs.readFile(path.join(DIR, "index.json"), "utf8"));
    } catch {
      /* first use */
    }
  }
  if (index && Date.now() - index.checkedAt < RECHECK_MS) return index;
  indexing ||= buildIndex(index)
    .then(async (fresh) => {
      index = fresh;
      await save(path.join(DIR, "index.json"), JSON.stringify(fresh)).catch((e) => console.warn("[Places] could not save the index:", e.message));
      return fresh;
    })
    .finally(() => {
      indexing = null;
    });
  // An older list still works while the new one loads
  if (index) {
    indexing.catch((e) => console.warn("[Places] release check failed:", e?.message));
    return index;
  }
  return indexing;
}

// A file's own directory is big in memory: keep the last two
const footers = new Map<string, Promise<FileMetaData>>();
function footer(f: FileRef) {
  let p = footers.get(f.key);
  if (!p) {
    p = parquetMetadataAsync(remote(f), { initialFetchSize: 1 << 22 });
    p.catch(() => footers.delete(f.key));
    footers.set(f.key, p);
    if (footers.size > 2) footers.delete(footers.keys().next().value as string);
  }
  return p;
}

// ------------------------------ One area ------------------------------

const clean = (s: unknown) => String(s ?? "").replace(/[\t\r\n]+/g, " ").trim();

async function downloadArea(ix: Index, w: number, s: number, e: number, n: number): Promise<string[]> {
  const rows: string[] = [];
  const hits = ix.blocks.filter((b) => b[3] <= e && b[5] >= w && b[4] <= n && b[6] >= s);
  await runAll(hits, 6, async ([file, row, count]) => {
    const f = ix.files[file];
    const data: any[] = await parquetReadObjects({ file: remote(f), metadata: await footer(f), columns: COLUMNS, rowStart: row, rowEnd: row + count, compressors });
    for (const o of data) {
      const lng = o.bbox?.xmin;
      const lat = o.bbox?.ymin;
      const name = clean(o.names?.primary);
      if (!name || !(lng >= w && lng <= e && lat >= s && lat <= n)) continue;
      if (o.confidence < 0.25 || /closed/.test(o.operating_status || "")) continue;
      const a = o.addresses?.[0] || {};
      const street = clean(a.freeform);
      const town = clean(a.locality);
      const address = [street, street.toLowerCase().includes(town.toLowerCase()) ? "" : town].filter(Boolean).join(", ");
      rows.push([name, address, clean(a.country), lat.toFixed(6), lng.toFixed(6), Number(o.confidence || 0).toFixed(2), clean(o.basic_category).replace(/_/g, " "), clean(o.brand?.names?.primary)].join("\t"));
    }
  });
  return rows;
}

const NAME = 3; // a word from the name or brand
const KIND = 2; // from the category ("hospital")
const ADDRESS = 1;
const INITIALS = "initials:";

function indexArea(rows: string[]): Area {
  const places: OverturePlace[] = [];
  const refs = new Map<string, number[]>();
  const nameWords = new Uint8Array(rows.length);
  rows.forEach((line, i) => {
    const [name, address, country, lat, lng, confidence, kind, brand] = line.split("\t");
    places.push({ name, address, country, lat: Number(lat), lng: Number(lng), confidence: Number(confidence) });
    const seen = new Set<string>();
    const add = (list: string[], field: number) => {
      for (const x of list) {
        if (seen.has(x) || x.length > 24) continue;
        seen.add(x);
        const r = refs.get(x);
        if (r) r.push(i * 4 + field);
        else refs.set(x, [i * 4 + field]);
      }
    };
    const nw = words(name);
    nameWords[i] = Math.min(255, nw.length);
    add(nw, NAME);
    // "D Mart" must also be found as "dmart"
    add(nw.slice(1).map((x, j) => nw[j] + x), NAME);
    add(words(brand || ""), NAME);
    // "TRL" = The Real Leads. Marked, so it is only found when typed exactly
    if (nw.length >= 3 && nw.length <= 5) add([INITIALS + nw.map((x) => x[0]).join("")], NAME);
    add(words(kind || ""), KIND);
    add(words(address), ADDRESS);
  });
  return { places, nameWords, vocab: [...refs].map(([word, r]) => ({ word, sound: sound(word), refs: Uint32Array.from(r) })) };
}

const areas = new Map<string, Promise<Area>>();
const sizes = new Map<string, number>();

async function loadArea(ix: Index, key: string, box: [number, number, number, number]): Promise<Area> {
  const file = path.join(DIR, ix.release, `${key}.tsv.gz`);
  let rows: string[];
  try {
    rows = (await promisify(gunzip)(await fs.readFile(file))).toString("utf8").split("\n").filter(Boolean);
  } catch {
    rows = await downloadArea(ix, ...box);
    await promisify(gzip)(rows.join("\n"))
      .then((z) => save(file, z))
      .catch((e) => console.warn("[Places] could not save an area:", e.message));
  }
  return indexArea(rows);
}

async function getArea(lat: number, lng: number, reach: number): Promise<Area> {
  const ix = await getIndex();
  const key = `${lat.toFixed(2)}_${lng.toFixed(2)}_${reach}`;
  const id = `${ix.release}/${key}`;
  let p = areas.get(id);
  if (p) {
    areas.delete(id); // move to the end: most recently used
    areas.set(id, p);
    return p;
  }
  const wide = reach / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  p = loadArea(ix, key, [lng - wide, lat - reach, lng + wide, lat + reach]);
  areas.set(id, p);
  try {
    const area = await p;
    sizes.set(id, area.places.length);
    let total = [...sizes.values()].reduce((a, b) => a + b, 0);
    for (const old of [...areas.keys()]) {
      if (total <= MAX_PLACES_IN_MEMORY || old === id) continue;
      total -= sizes.get(old) || 0;
      if (sizes.delete(old)) areas.delete(old);
    }
    return area;
  } catch (e) {
    areas.delete(id);
    throw e;
  }
}

// ------------------------------ Search ------------------------------

/** Words that say little about which business is meant */
const WEAK = new Set("in near at the of and shop store showroom office branch road india ltd limited pvt private company co".split(" "));
const FIELD_WEIGHT = [0, 0.5, 0.85, 1];

/** Businesses around a point that match the words, spelling mistakes allowed. Best first; `score` is 0–1. */
export async function searchArea(query: string[], lat: number, lng: number, reach: number, limit = 8): Promise<(OverturePlace & { score: number })[]> {
  const area = await getArea(lat, lng, reach);
  const n = area.places.length;
  const total = new Float32Array(n);
  const inName = new Uint8Array(n);
  const weights = query.map((q) => (WEAK.has(q) ? 0.25 : 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!n || !sum) return [];

  const find = (text: string, least: number, into: Float32Array, named: Uint8Array) => {
    const s = sound(text);
    for (const v of area.vocab) {
      const hit = v.word.startsWith(INITIALS) ? (v.word === INITIALS + text ? 0.9 : 0) : similar(text, s, v.word, v.sound);
      if (hit < least || !hit) continue;
      for (const r of v.refs) {
        const i = r >> 2;
        const field = r & 3;
        const score = hit * FIELD_WEIGHT[field];
        if (score > into[i]) into[i] = score;
        if (field === NAME) named[i] = 1;
      }
    }
  };
  const perWord = query.map((q) => {
    const score = new Float32Array(n);
    const named = new Uint8Array(n);
    find(q, 0, score, named);
    return { score, named };
  });
  // "d mart" typed for "DMart"
  for (let k = 0; k + 1 < query.length; k++) {
    const score = new Float32Array(n);
    const named = new Uint8Array(n);
    find(query[k] + query[k + 1], 0.85, score, named);
    for (let i = 0; i < n; i++) {
      if (!score[i]) continue;
      for (const w of [perWord[k], perWord[k + 1]]) {
        if (score[i] > w.score[i]) w.score[i] = score[i];
        w.named[i] ||= named[i];
      }
    }
  }
  perWord.forEach((w, k) => {
    for (let i = 0; i < n; i++) {
      total[i] += (w.score[i] * weights[k]) / sum;
      inName[i] += w.named[i];
    }
  });

  const least = query.length > 2 ? 0.6 : 0.65;
  const found: { i: number; rank: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (total[i] < least) continue;
    found.push({ i, rank: total[i] + 0.1 * area.places[i].confidence + 0.08 * Math.min(1, inName[i] / Math.max(1, area.nameWords[i])) });
  }
  found.sort((a, b) => b.rank - a.rank);
  const out: (OverturePlace & { score: number })[] = [];
  for (const { i } of found) {
    const p = area.places[i];
    // The same business is often listed twice, a few metres apart
    const twin = out.some((o) => o.name.toLowerCase() === p.name.toLowerCase() && Math.abs(o.lat - p.lat) < 0.002 && Math.abs(o.lng - p.lng) < 0.002);
    if (!twin) out.push({ ...p, score: total[i] });
    if (out.length >= limit) break;
  }
  return out;
}
