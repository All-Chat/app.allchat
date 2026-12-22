/* eslint-disable @typescript-eslint/no-explicit-any */
/** Which campaigns each sending worker takes. Used by workers/mainWorker.ts. */
export interface WorkerPlan {
  id: string;
  name: string;
  /** Empty = in the shared pool: takes anyone's campaigns. */
  userIds: string[];
}

/**
 * Mongo filter for the jobs one worker may take. `id` null = the built-in shared worker.
 * Any free pool worker takes the oldest waiting campaign, whoever it belongs to. A reserved
 * worker takes its own users' campaigns; while it is busy (`busy`), the pool takes those too.
 * A team member follows their own worker if they have one, else their main account's.
 */
export function jobsFor(id: string | null, plans: WorkerPlan[], busy: Set<string> = new Set()): Record<string, any> {
  const mine = plans.find((p) => p.id === id)?.userIds || [];
  if (mine.length) {
    const assigned = plans.flatMap((p) => p.userIds);
    return { $or: [{ "data.userId": { $in: mine } }, { "data.userId": { $nin: assigned }, "data.payerId": { $in: mine } }] };
  }
  const kept = plans.filter((p) => !busy.has(p.id)).flatMap((p) => p.userIds);
  return { "data.userId": { $nin: kept }, "data.payerId": { $nin: kept } };
}

/* ------------------------------------------------- several workers on one campaign */

/** WhatsApp takes about 80 messages a second per number; one worker sends about 10 to 20. */
export const MAX_WORKERS_PER_NUMBER = Math.max(1, Number(process.env.CAMPAIGN_MAX_WORKERS_PER_NUMBER || 4));
/** Free workers join a campaign that would still need longer than this. */
export const HELP_AFTER_SECONDS = 120;
/** A user's own workers have nothing else to do, so they join much sooner. */
export const OWN_HELP_AFTER_SECONDS = 10;

export interface ActiveCampaign {
  id: string;
  number: string;
  userId: string;
  payerId: string;
  /** Workers sending it now. */
  workers: number;
  /** People still waiting; null until counted. */
  left: number | null;
  /** The last batches, to know the real speed of one worker. */
  batches: { n: number; ms: number }[];
}

/** Seconds a campaign still needs at its real speed. 0 = not known yet. */
export function secondsLeft(c: ActiveCampaign): number {
  const n = c.batches.reduce((s, b) => s + b.n, 0);
  const ms = c.batches.reduce((s, b) => s + b.ms, 0);
  if (!c.left || c.batches.length < 3 || !n) return 0;
  return ((c.left / n) * ms) / 1000 / Math.max(1, c.workers);
}

/**
 * The campaign a free worker should help with: the one that needs longest, or null.
 * The pool leaves a campaign to its user's own workers while one of them is free.
 */
export function campaignToHelp(id: string | null, plans: WorkerPlan[], active: Iterable<ActiveCampaign>, slowed: (number: string) => boolean, busy: Set<string> = new Set()): ActiveCampaign | null {
  const list = [...active];
  const mine = plans.find((p) => p.id === id)?.userIds || [];
  let best: ActiveCampaign | null = null;
  for (const c of list) {
    if (!c.workers || slowed(c.number)) continue;
    const owner = plans.some((p) => p.userIds.includes(c.userId)) ? c.userId : c.payerId;
    if (mine.length ? !mine.includes(owner) : plans.some((p) => p.userIds.includes(owner) && !busy.has(p.id))) continue;
    const onNumber = list.filter((x) => x.number === c.number).reduce((s, x) => s + x.workers, 0);
    if (onNumber >= MAX_WORKERS_PER_NUMBER || secondsLeft(c) < (mine.length ? OWN_HELP_AFTER_SECONDS : HELP_AFTER_SECONDS)) continue;
    if (!best || secondsLeft(c) > secondsLeft(best)) best = c;
  }
  return best;
}
