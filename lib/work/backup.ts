/** The website's safety net: does a category's work while its worker program is not running. */
import { connectDB } from "@/lib/mongodb";
import WorkerBeat from "@/models/WorkerBeat";
import { WORK_CATEGORIES } from "./categories";
import { workLoop } from "./runner";

/** A program that restarts is back well within this time. */
const SILENT_MS = 90_000;
const CHECK_MS = 30_000;

export function startBackup() {
  const startedAt = Date.now();
  const helping = new Map<string, { on: boolean }>();

  const check = async () => {
    try {
      await connectDB();
      const beats = await WorkerBeat.find().select("at").lean();
      const seen = new Map(beats.map((b) => [String(b._id), new Date(b.at || 0).getTime()]));
      for (const { id, label, program } of WORK_CATEGORIES) {
        if (id === "campaign") continue;
        const silent = Date.now() - Math.max(startedAt, seen.get(id) || 0) > SILENT_MS;
        const mine = helping.get(id);
        if (silent && !mine) {
          const run = { on: true };
          helping.set(id, run);
          console.warn(`[workers] ${program} is not running. The website does "${label}" until it is back.`);
          workLoop(id, true, () => run.on);
        } else if (!silent && mine) {
          mine.on = false;
          helping.delete(id);
          console.log(`[workers] ${program} is back: "${label}" is done there again.`);
        }
      }
    } catch (e) {
      console.error("[workers] check failed:", (e as Error)?.message || e);
    } finally {
      setTimeout(check, CHECK_MS);
    }
  };
  setTimeout(check, 10_000);
}
