/* eslint-disable @typescript-eslint/no-explicit-any */
/** What each work category does. Everything is claimed in the database first, so more workers never do the same thing twice. */
import { Job } from "@/lib/queue";
import { categoryById } from "./categories";
import { workQueue } from "./hand-over";

const LEASE_MS = 2 * 60_000;
/** When each now-and-then check last ran */
const last = new Map<string, number>();

/** Jobs the website handed over (lib/work/hand-over.ts), by category and name. */
const JOBS: Record<string, Record<string, (d: any) => Promise<unknown>>> = {
  stats: {
    "campaign-stats": async (d) => (await import("@/lib/campaign-stats")).refreshCampaignStats(d.ids),
    dashboard: async (d) => (await import("@/lib/dashboard-numbers")).refreshDashboardNumbers(d.userId),
  },
  reports: {
    "campaign-sheet": async (d) => (await import("@/lib/campaign-sheet-report")).writeCampaignSheet(d.campaignId, d.userId),
  },
  ecommerce: {
    "store-event": async (d) => (await import("@/lib/stores/service")).handleStoreEvent(d.connectionId, d.topic, d.body),
  },
  social: {
    publish: async (d) => (await import("@/lib/meta-publish")).publishPost(d.postId),
    offer: async (d) => (await import("@/lib/messenger-messages")).sendOffer(d.offerId),
  },
  telegram: {
    broadcast: async (d) => (await import("@/lib/telegram-broadcast")).runBroadcast(d.id),
    edit: async (d) => (await import("@/lib/telegram-broadcast")).editSentBroadcast(d.id, d.input),
  },
  integrations: {
    event: async (d) => (await import("@/lib/integrations/server")).deliverEvent(d.connectionId, d.type, d.data),
    "number-health": async (d) => (await import("@/lib/number-health")).checkNumberHealth(d.wabaId),
    "phone-app": async (d) => (await import("@/lib/phone-app")).savePhoneApp(d.field, d.value),
    "phone-app-account": async (d) => (await import("@/lib/phone-app")).phoneAppAccount(d.event, d.wabaId, d.reason),
  },
};

/** Nothing was waiting a moment ago: the other workers of this program needn't ask again. */
const quietUntil = new Map<string, number>();

async function takeJob(category: string): Promise<any> {
  const now = Date.now();
  if (now < (quietUntil.get(category) || 0)) return null;
  const queue = workQueue(category);
  const stuck = now - (last.get(`stuck:${category}`) || 0) > 30_000;
  if (stuck) last.set(`stuck:${category}`, now);
  const job =
    (await Job.findOneAndUpdate({ queue, status: "pending" }, { $set: { status: "processing", lockedAt: new Date(now) } }, { sort: { createdAt: 1 }, returnDocument: "after" }).lean()) ||
    // Its program stopped half-way
    (stuck &&
    (await Job.findOneAndUpdate({ queue, status: "processing", lockedAt: { $lt: new Date(now - LEASE_MS) } }, { $set: { lockedAt: new Date(now) } }, { sort: { createdAt: 1 }, returnDocument: "after" }).lean()));
  if (!job) quietUntil.set(category, now + (categoryById(category)?.everyMs || 1000) * 0.8);
  return job;
}

/** Does up to `max` waiting jobs together. Returns how many. */
async function runJobs(category: string, max: number, onWork?: (w: boolean) => void): Promise<number> {
  const jobs: any[] = [];
  while (jobs.length < max) {
    const j = await takeJob(category);
    if (!j) break;
    jobs.push(j);
  }
  if (!jobs.length) return 0;
  onWork?.(true);
  const alive = setInterval(() => {
    Job.updateMany({ _id: { $in: jobs.map((j) => j._id) }, status: "processing" }, { $set: { lockedAt: new Date() } }).catch(() => {});
  }, 30_000);
  try {
    await Promise.all(
      jobs.map(async (j) => {
        try {
          const run = JOBS[category]?.[j.name];
          if (!run) throw new Error(`Unknown job ${j.name}`);
          await run(JSON.parse(j.data?.json || "{}"));
          await Job.deleteOne({ _id: j._id });
        } catch (e: any) {
          console.error(`[${category}] ${j.name} failed:`, e?.message || e);
          await Job.updateOne({ _id: j._id }, { $set: { status: "failed", error: String(e?.message || e).slice(0, 500) }, $unset: { lockedAt: 1 } }).catch(() => {});
        }
      }),
    );
  } finally {
    clearInterval(alive);
    onWork?.(false);
  }
  return jobs.length;
}

/** Checks that only need doing now and then, although the category itself is looked at every second. */
async function nowAndThen(key: string, everyMs: number, fn: () => Promise<number>): Promise<number> {
  if (Date.now() - (last.get(key) || 0) < everyMs) return 0;
  last.set(key, Date.now());
  return fn();
}

/** One round of a category. Returns how many things were done (0 = nothing to do). */
export async function runCategory(id: string, lead: boolean, onWork?: (w: boolean) => void): Promise<number> {
  const shown = async (fn: () => Promise<number>) => {
    onWork?.(true);
    try {
      return await fn();
    } finally {
      onWork?.(false);
    }
  };
  switch (id) {
    case "schedule": {
      const n = await (await import("@/lib/start-campaign")).runDueCampaigns();
      if (lead) await (await import("@/lib/repeat-campaigns")).runRepeats().catch((e: any) => console.error("[repeat]", e?.message));
      return n + (await (await import("@/lib/ab-test")).runDueTests().catch((e: any) => (console.error("[ab test]", e?.message), 0)));
    }
    case "delivery":
      return (await import("@/lib/delivery-updates")).saveDeliveryUpdates(onWork);
    case "stats":
      return runJobs("stats", 1, onWork);
    case "reports":
      return runJobs("reports", 1, onWork);
    case "sheet":
      // Always 0: a sheet is looked at again after its own interval, not at once
      await shown(async () => (await import("@/lib/sheet-campaign")).runSheets(lead));
      return 0;
    case "drip": {
      if (lead) {
        const a = await (await import("@/lib/drip-sheet")).syncDueDripSheets();
        const b = await (await import("@/lib/drip-segment")).syncDueDripSegments();
        if (a + b > 0) console.log(`💧 Drip: ${a + b} new contact(s)`);
      }
      return shown(async () => (await import("@/lib/drip")).processDueDripEnrollments());
    }
    case "appointments": {
      const r = await (await import("@/lib/appointments")).runAppointmentJobs();
      // Waits its full minute: a reminder that failed must not be tried again and again
      if (r.reminders || r.birthdays) console.log(`📅 Appointments: ${r.reminders} reminder(s), ${r.birthdays} birthday wish(es)`);
      return 0;
    }
    case "ecommerce": {
      const n = await runJobs("ecommerce", 1, onWork);
      return n + (lead ? await nowAndThen("carts", 60_000, async () => (await import("@/lib/stores/service")).runDueCartReminders()) : 0)
        + (lead ? await nowAndThen("parcels", 60_000, async () => (await import("@/lib/shipping/service")).followParcels()) : 0);
    }
    case "followups":
      if (lead) await nowAndThen("later-chats", 20_000, async () => (await import("@/lib/chat-jobs")).wakeChats().catch((e: any) => (console.error("[later]", e?.message), 0)));
      if (lead) await nowAndThen("leads", 15_000, async () => (await import("@/lib/lead-alerts")).checkNewLeads().catch((e: any) => (console.error("[lead alerts]", e?.message), 0)));
      return (await (await import("@/lib/chat-follow-ups")).sendOneFollowUp()) + (await (await import("@/lib/scheduled-messages")).sendOneScheduled());
    case "social": {
      const n = await runJobs("social", 1, onWork);
      return n + (lead ? await nowAndThen("posts", 30_000, async () => (await import("@/lib/meta-publish")).publishDuePosts()) : 0);
    }
    case "telegram": {
      if (lead) await nowAndThen("broadcasts", 30_000, async () => (await import("@/lib/telegram-broadcast")).runDueBroadcasts());
      return runJobs("telegram", 1, onWork);
    }
    case "integrations": {
      const n = await runJobs("integrations", 5, onWork);
      if (lead) {
        const quiet = (e: any) => (console.error("[alerts]", e?.message || e), 0);
        await nowAndThen("recharges", 60_000, async () => (await import("@/lib/recharge")).checkOpenRecharges().catch(quiet));
        await nowAndThen("balances", 5 * 60_000, async () => (await import("@/lib/alerts")).checkBalances().catch(quiet));
        await nowAndThen("autopay", 2 * 60_000, async () => (await import("@/lib/autopay")).checkAutoPays().catch(quiet));
        await nowAndThen("numbers", 60_000, async () => (await import("@/lib/number-setup")).setUpWaitingNumbers().catch(quiet));
        await nowAndThen("phone-apps", 60_000, async () => (await import("@/lib/phone-app")).syncWaitingPhoneApps().catch(quiet));
        await nowAndThen("late-tickets", 5 * 60_000, async () => (await import("@/lib/chat-jobs")).lateTickets().catch(quiet));
        await nowAndThen("daily", 10 * 60_000, async () => (await import("@/lib/chat-jobs")).dailySummaries().catch(quiet));
        await nowAndThen("quiet-chats", 3600_000, async () => (await import("@/lib/chat-jobs")).finishQuietChats().catch(quiet));
        await nowAndThen("plans", 3600_000, async () => (await import("@/lib/plan-alerts")).checkPlans().catch(quiet));
        await nowAndThen("reseller-prices", 3600_000, async () => (await import("@/lib/reseller-prices")).liftCustomerPrices().catch(quiet));
        await nowAndThen("health", 3 * 3600_000, async () => (await import("@/lib/number-health")).checkNumberHealth().catch(quiet));
      }
      return n + (lead ? await nowAndThen("contacts", 10 * 60_000, async () => (await import("@/lib/google-workspace")).runDueGoogleContactsSyncs()) : 0);
    }
    default:
      return 0;
  }
}
