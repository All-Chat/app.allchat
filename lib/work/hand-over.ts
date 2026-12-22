/* eslint-disable @typescript-eslint/no-explicit-any */
/** The website gives slow work to a worker instead of doing it itself. */
import { connectDB } from "@/lib/mongodb";
import { Job } from "@/lib/queue";

export const workQueue = (category: string) => `work:${category}`;

/**
 * Puts one job in the line of a category (what it does: lib/work/handlers.ts).
 * With `once`, a job with the same key that is still waiting is not added again.
 */
export async function handOver(category: string, name: string, data: Record<string, any>, once?: string): Promise<void> {
  await connectDB();
  // As text: order and event data can have keys the database doesn't accept.
  const doc = { queue: workQueue(category), name, data: { json: JSON.stringify(data), ...(once ? { key: once } : {}) }, status: "pending", createdAt: new Date(), opts: {} };
  if (once) await Job.updateOne({ queue: doc.queue, status: "pending", "data.key": once }, { $setOnInsert: { name, data: doc.data, createdAt: doc.createdAt, opts: {} } }, { upsert: true });
  else await Job.create(doc);
}
