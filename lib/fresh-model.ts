/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";

/**
 * Drops a saved model that is from before its schema was changed, so the next line makes a new one. A running dev
 * server keeps old models, and Mongoose silently throws away fields an old model doesn't know: a new setting looks
 * saved but isn't. On the live site nothing is ever dropped, because every start is fresh.
 */
export function dropOldModel(name: string, schema: { paths: Record<string, any> }) {
  const saved = mongoose.models[name];
  if (!saved) return;
  const same = Object.entries(schema.paths).every(([path, now]) => {
    const old: any = saved.schema.path(path);
    return old && String(old.enumValues || "") === String(now.enumValues || "");
  });
  if (!same) mongoose.deleteModel(name);
}
