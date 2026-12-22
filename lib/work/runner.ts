/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs the work categories (lib/work/categories.ts). Used by the programs in workers/*.ts, and
 * by the website itself only for a category whose program is not running (instrumentation.ts).
 */
import { connectDB } from "@/lib/mongodb";
import SendWorker from "@/models/SendWorker";
import WorkerBeat from "@/models/WorkerBeat";
import { categoryById } from "./categories";
import { runCategory } from "./handlers";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);

let stopping = false;
const busy = new Map<string, number>();
const done = new Map<string, number>();

export function builtInCount(id: string): number {
  const n = Number(process.env[`WORKERS_${id.toUpperCase()}`]);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 20) : categoryById(id)?.builtIn || 1;
}

export const countDone = (id: string, n: number) => void done.set(id, (done.get(id) || 0) + n);
export const markBusy = (id: string, step: 1 | -1) => void busy.set(id, Math.max(0, (busy.get(id) || 0) + step));

/** Tells the admin panel (and the website) that this category is being looked after. */
export async function beat(id: string) {
  const n = done.get(id) || 0;
  done.set(id, 0);
  const day = today();
  const set = { at: new Date(), builtIn: builtInCount(id), busy: busy.get(id) || 0 };
  try {
    const same = await WorkerBeat.updateOne({ _id: id, day }, { $set: set, $inc: { done: n } });
    if (!same.matchedCount) await WorkerBeat.updateOne({ _id: id }, { $set: { ...set, day, done: n } }, { upsert: true });
  } catch (e) {
    countDone(id, n);
    throw e;
  }
}

/** One worker: does the work, then waits a little and looks again. `lead` also does the shared checks. */
export async function workLoop(id: string, lead: boolean, go: () => boolean, onWork?: (working: boolean) => void) {
  const every = categoryById(id)!.everyMs;
  while (go() && !stopping) {
    let n = 0;
    markBusy(id, 1);
    try {
      await connectDB();
      n = await runCategory(id, lead, onWork);
      countDone(id, n);
    } catch (e: any) {
      console.error(`[${id}] worker error:`, e?.message || e);
    } finally {
      markBusy(id, -1);
    }
    // More may be waiting: look again at once. Nothing: rest in short steps, so a stop is quick.
    const until = Date.now() + (n > 0 ? 50 : every);
    while (Date.now() < until && go() && !stopping) await sleep(Math.min(500, Math.max(10, until - Date.now())));
  }
}

const loops = new Set<Promise<unknown>>();
const track = (p: Promise<unknown>) => {
  loops.add(p);
  p.finally(() => loops.delete(p));
};

/** Starts the built-in workers of these categories, and the ones the admin adds. */
export async function startWork(ids: string[]) {
  const extra = new Map<string, boolean>();
  for (const id of ids) for (let i = 0; i < builtInCount(id); i++) track(workLoop(id, i === 0, () => true));
  console.log(`🚀 Workers: ${ids.map((id) => `${categoryById(id)?.label} ×${builtInCount(id)}`).join(", ")}`);

  while (!stopping) {
    try {
      await connectDB();
      const rows: any[] = await SendWorker.find({ category: { $in: ids } }).select("name category").lean();
      const now = new Set(rows.map((r) => String(r._id)));
      for (const key of extra.keys()) if (!now.has(key)) extra.delete(key);
      for (const r of rows) {
        const key = String(r._id);
        if (extra.has(key)) continue;
        extra.set(key, true);
        console.log(`🚀 Worker started: ${r.name} (${r.category})`);
        let shown = false;
        const show = (working: boolean) => {
          if (working === shown) return;
          shown = working;
          SendWorker.updateOne({ _id: r._id }, { $set: { currentCampaign: working ? "Working" : "" } }).catch(() => {});
        };
        track(workLoop(r.category, false, () => extra.has(key), show));
      }
      if (rows.length) await SendWorker.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { lastSeenAt: new Date() } });
      await Promise.all(ids.map(beat));
    } catch (e: any) {
      console.error("[workers] refresh failed:", e?.message || e);
    }
    await sleep(5000);
  }
}

/** Finish what is being done, start nothing new. */
export async function stopWork(maxMs = 25_000) {
  stopping = true;
  await Promise.race([Promise.all([...loops]), sleep(maxMs)]);
}

/** A whole worker program: runs the categories and stops cleanly. */
export function workerProgram(name: string, ids: string[]) {
  lowerPriority();
  let once = false;
  const shutDown = async () => {
    if (once) return;
    once = true;
    console.log(`${name} shutting down...`);
    await stopWork();
    process.exit(0);
  };
  process.on("SIGTERM", shutDown);
  process.on("SIGINT", shutDown);
  connectDB()
    .then(() => {
      console.log(`✅ ${name} connected to MongoDB`);
      return startWork(ids);
    })
    .catch((e: any) => {
      console.error(`❌ ${name} failed:`, e?.message || e);
      process.exit(1);
    });
}

/** When the server's CPU is full, the website goes first. */
export function lowerPriority() {
  import("os")
    .then((os) => os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL))
    .catch((e) => console.warn("Could not lower the worker priority:", e?.message || e));
}
