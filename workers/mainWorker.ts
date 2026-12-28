/* eslint-disable @typescript-eslint/no-require-imports */
/* eslint-disable @typescript-eslint/no-explicit-any */

// workers/mainWorker.ts
// Improved campaign worker: renewable job lease, batch report claiming,
// safe pause handling, bounded concurrent sends, and performance logging.

require('dotenv').config({ path: '.env.local' });

import { getOptOutSet, isOptedOut } from '../lib/drip';
import { isOffer, offerOver } from '../lib/offers';
import { capOf, hadEnough } from '../lib/offer-cap';
import { randomUUID } from 'crypto';
import { connectDB } from '../lib/mongodb';
import Campaign from '../models/Campaign';
import CampaignReport from '../models/CampaignReport';
import User from '../models/User';
import Message from '../models/Message';
import mongoose from 'mongoose';
import { handOver } from '../lib/work/hand-over';
import { beat, builtInCount, countDone, lowerPriority, markBusy } from '../lib/work/runner';
import { Job, Cache } from '../lib/queue';
import SendWorker from '../models/SendWorker';
import { campaignToHelp, jobsFor, type ActiveCampaign, type WorkerPlan } from '../lib/send-workers';
import { getPriceForRecipient } from '../lib/billing';
import { priceListReady } from '../lib/price-list';
import { costOf, giveBack, payBatch } from '../lib/prepaid';
import { mergeButtonParams, trackVariableLinks, trackedButtonParams } from '../lib/link-tracking';
import {
  buildCarouselComponentsFromMeta,
  buildCommerceComponentsForTemplate,
  resolveWhatsAppCredentials,
  sampleHeaderParam,
  uploadComponentMedia,
} from '../lib/commerce';
import { rememberPayment } from '../lib/payment-requests';
import { codeButton } from '../lib/template-kinds';

const CAMPAIGN_QUEUE = 'campaign-processing';
const REPORT_BATCH_SIZE = Math.max(1, Number(process.env.CAMPAIGN_BATCH_SIZE || 20));
const SEND_CONCURRENCY = Math.max(1, Number(process.env.CAMPAIGN_SEND_CONCURRENCY || 20));
const JOB_LEASE_MS = 2 * 60 * 1000;
const JOB_HEARTBEAT_MS = 30 * 1000;
const REPORT_LEASE_MS = 3 * 60 * 1000;
const REPORT_HEARTBEAT_MS = 30 * 1000;
const META_API_VERSION = process.env.WHATSAPP_GRAPH_API_VERSION || 'v21.0';
const BATCH_PAUSE_MS = Math.max(0, Number(process.env.CAMPAIGN_BATCH_PAUSE_MS || 100));

lowerPriority();

connectDB()
  .then(async () => {
    console.log('✅ Main Worker connected to MongoDB');
    console.log(`⚙️ Campaign config: batch=${REPORT_BATCH_SIZE}, concurrency=${SEND_CONCURRENCY}, pause=${BATCH_PAUSE_MS}ms`);
    startCampaignWorkers();
    startWorker('counts-processing', async (job) => {
      if (job.name === 'generate-counts') {
        return generateCountsData(job.data.userId, job.data.page, job.data.limit, job.data.cacheKey, job.data.lockKey);
      }
      return null;
    }, 5);
    console.log('🚀 Standalone main worker process started.');
  })
  .catch((err) => {
    console.error('❌ Worker process failed:', err);
    process.exit(1);
  });

export async function ensureDbConnected() {
  if (mongoose.connection.readyState !== 1) await connectDB();
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function startWorker(queueName: string, processor: (job: any) => Promise<any>, concurrency = 1) {
  for (let i = 0; i < concurrency; i++) {
    (async () => {
      while (true) {
        try {
          await ensureDbConnected();
          const now = new Date();
          const job = await Job.findOneAndUpdate(
            {
              queue: queueName,
              $or: [
                { status: 'pending' },
                { status: 'processing', lockedAt: { $lt: new Date(now.getTime() - JOB_LEASE_MS) } },
              ],
            },
            { $set: { status: 'processing', lockedAt: now } },
            { sort: { createdAt: 1 }, returnDocument: 'after' },
          ).lean();

          if (!job) {
            await sleep(1000);
            continue;
          }

          const heartbeat = setInterval(() => {
            Job.updateOne({ _id: job._id, status: 'processing' }, { $set: { lockedAt: new Date() } })
              .catch((e: { message: any; }) => console.error(`[${queueName}] heartbeat failed:`, e?.message || e));
          }, JOB_HEARTBEAT_MS);

          try {
            const result = await processor({ id: job._id.toString(), name: job.name, data: job.data });
            if (job.opts?.removeOnComplete || job.opts?.removeOnFail) {
              await Job.deleteOne({ _id: job._id });
            } else {
              await Job.updateOne({ _id: job._id }, { $set: { status: 'completed', result }, $unset: { lockedAt: 1 } });
            }
          } catch (err: any) {
            console.error(`[${queueName}] job ${job._id} failed:`, err?.stack || err);
            await Job.updateOne(
              { _id: job._id },
              { $set: { status: 'failed', error: err?.message || 'Unknown worker error' }, $unset: { lockedAt: 1 } },
            ).catch(() => {});
          } finally {
            clearInterval(heartbeat);
          }
        } catch (err: any) {
          console.error(`[${queueName}] polling error:`, err?.message || err);
          await sleep(2000);
        }
      }
    })();
  }
}

// ---------------------------------------------------------------------------
// CAMPAIGN WORKER
// ---------------------------------------------------------------------------

/** Workers the admin created (Admin Panel → Workers), refreshed every few seconds. */
let plans: WorkerPlan[] = [];
const running = new Set<string>();
/** Added workers that have a campaign now. */
const busyWorkers = new Set<string>();
/** A campaign's settings are read once and shared, not downloaded again by every worker. */
type Sending = ActiveCampaign & { doc: any; claiming: Promise<unknown> };
const active = new Map<string, Sending>();
/** Numbers WhatsApp told to slow down: no extra workers on them until this time. */
const slowUntil = new Map<string, number>();
const isSlowed = (number: string) => (slowUntil.get(number) || 0) > Date.now();
/** The program was asked to stop: finish the messages being sent, start no new ones. */
let stopping = false;
const MAX_JOB_TRIES = 5;

const waitingJob = () => ({
  $or: [
    { status: 'pending' },
    { status: 'processing', lockedAt: { $lt: new Date(Date.now() - JOB_LEASE_MS) } },
  ],
});

/** The built-in workers look one after another, not all at once, while nothing is waiting. */
let quietUntil = 0;

async function pickCampaignJob(workerId: string | null): Promise<any> {
  if (!workerId && Date.now() < quietUntil) return null;
  const job = await Job.findOneAndUpdate(
    { queue: CAMPAIGN_QUEUE, $and: [waitingJob(), jobsFor(workerId, plans, busyWorkers)] },
    { $set: { status: 'processing', lockedAt: new Date() } },
    { sort: { createdAt: 1 }, returnDocument: 'after' },
  ).lean();
  if (!workerId && !job) quietUntil = Date.now() + 600;
  return job;
}

function joinCampaign(data: any): Sending {
  const id = String(data.campaignId);
  let c = active.get(id);
  if (!c) {
    c = { id, number: String(data.PHONE_NUMBER_ID), userId: String(data.userId), payerId: String(data.payerId), workers: 0, left: null, batches: [], doc: null, claiming: Promise.resolve() };
    active.set(id, c);
  }
  c.workers++;
  markBusy('campaign', 1);
  return c;
}

function leaveCampaign(c: Sending) {
  c.workers--;
  markBusy('campaign', -1);
  if (c.workers <= 0 && active.get(c.id) === c) active.delete(c.id);
}

/** The built-in shared worker, plus one for each worker the admin created. */
async function startCampaignWorkers() {
  let ready = false;
  while (true) {
    try {
      await ensureDbConnected();
      const rows: any[] = await SendWorker.find({ category: { $in: ['campaign', null] } }).select('name userIds').lean();
      plans = rows.map((w) => ({ id: String(w._id), name: w.name, userIds: w.userIds || [] }));
      if (!ready) {
        ready = true;
        for (let i = 0; i < builtInCount('campaign'); i++) startCampaignWorker(null);
      }
      for (const p of plans) {
        if (running.has(p.id)) continue;
        running.add(p.id);
        await SendWorker.updateOne({ _id: p.id }, { $set: { currentCampaign: '' } });
        startCampaignWorker(p.id).finally(() => running.delete(p.id));
      }
      await beat('campaign');
      if (plans.length) await SendWorker.updateMany({ _id: { $in: plans.map((p) => p.id) } }, { $set: { lastSeenAt: new Date() } });
    } catch (e: any) {
      console.error('[campaign-processing] worker list failed:', e?.message || e);
    }
    await sleep(5000);
  }
}

async function startCampaignWorker(workerId: string | null) {
  const label = workerId ? plans.find((p) => p.id === workerId)?.name || workerId : 'shared';
  console.log(`🚀 Campaign worker started: ${label}`);
  const showCampaign = (name: string) =>
    workerId ? SendWorker.updateOne({ _id: workerId }, { $set: { currentCampaign: name } }).catch(() => {}) : null;

  while (true) {
    // Deleted in the admin panel: its users are back on the shared pool.
    if (workerId && !plans.some((p) => p.id === workerId)) {
      console.log(`🛑 Campaign worker removed: ${label}`);
      return;
    }
    if (stopping) return;
    let job: any = null;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    try {
      await ensureDbConnected();
      job = await pickCampaignJob(workerId);

      if (!job) {
        // Nothing new is waiting: help a campaign that still needs long.
        const big = campaignToHelp(workerId, plans, active.values(), isSlowed, busyWorkers) as Sending | null;
        if (big?.doc) {
          await helpCampaign(workerId, big, label, showCampaign);
          continue;
        }
        // Added workers are mostly idle: look for work less often to keep the database free.
        await sleep(workerId ? 2000 : 750);
        continue;
      }

      heartbeat = setInterval(() => {
        Job.updateOne({ _id: job._id, status: 'processing' }, { $set: { lockedAt: new Date() } })
          .catch((e: { message: any; }) => console.error('[campaign-processing] heartbeat failed:', e?.message || e));
      }, JOB_HEARTBEAT_MS);

      if (job.name !== 'process-campaign') {
        await Job.deleteOne({ _id: job._id });
        continue;
      }

      if (workerId) {
        busyWorkers.add(workerId);
        const c: any = await Campaign.findById(job.data?.campaignId).select('name').lean().catch(() => null);
        await showCampaign(c?.name || '');
      }
      const sending = joinCampaign(job.data);
      const result = await processCampaignLoop(job.data, job._id, sending).finally(() => leaveCampaign(sending));

      // IMPORTANT: paused jobs are deliberately kept (status 'paused') by processCampaignLoop.
      // Do not delete them here or the campaign cannot resume.
      if (result === 'left') {
        await Job.updateOne({ _id: job._id, status: 'processing' }, { $set: { status: 'pending' }, $unset: { lockedAt: 1 } });
      } else if (result === 'paused') {
        console.log(`⏸ Campaign job ${job._id} paused; other campaigns continue.`);
      } else {
        await Job.deleteOne({ _id: job._id });
      }
    } catch (err: any) {
      console.error('[campaign-processing] worker error:', err?.stack || err);
      // A passing problem (database busy) must not end the campaign: put it back and go on.
      // After several tries it stays visible as failed for diagnosis.
      if (job?._id) {
        const tries = (job.tries || 0) + 1;
        const again = tries < MAX_JOB_TRIES;
        await Job.collection.updateOne(
          { _id: job._id },
          { $set: { status: again ? 'pending' : 'failed', tries, error: err?.message || 'Campaign worker error' }, $unset: { lockedAt: 1 } },
        ).catch(() => {});
      }
      await sleep(1500);
    } finally {
      if (heartbeat) clearInterval(heartbeat);
      if (job) {
        if (workerId) busyWorkers.delete(workerId);
        await showCampaign('');
      }
    }
  }
}

/** Sends part of a campaign another worker already runs, until it ends or new work arrives. */
async function helpCampaign(workerId: string | null, c: Sending, label: string, showCampaign: (name: string) => any) {
  const job = { campaignId: c.id, userId: c.userId, payerId: c.payerId, PHONE_NUMBER_ID: c.number, ACCESS_TOKEN: c.doc.sendToken };
  joinCampaign(job);
  if (workerId) busyWorkers.add(workerId);
  console.log(`🤝 ${label} helps campaign ${c.doc.name} (${c.workers} workers on it, ${c.left} left)`);
  try {
    await showCampaign(c.doc.name || '');
    await processCampaignLoop(job, null, c, async () =>
      !!(await Job.exists({ queue: CAMPAIGN_QUEUE, $and: [waitingJob(), jobsFor(workerId, plans, busyWorkers)] })));
  } catch (err: any) {
    // The campaign's own worker goes on; anything this one had claimed is released after its lease.
    console.error('[campaign-processing] helper error:', err?.stack || err);
    await sleep(1500);
  } finally {
    leaveCampaign(c);
    if (workerId) busyWorkers.delete(workerId);
    await showCampaign('');
  }
}

/** Workers on the same campaign claim one after another, so they never look at the same people. */
function claimNext(c: Sending) {
  const next = c.claiming.then(() => claimReportBatch(c.id, REPORT_BATCH_SIZE));
  c.claiming = next.catch(() => {});
  return next;
}

async function claimReportBatch(campaignId: any, limit: number) {
  // Use the native collection to avoid Mongoose strict-schema stripping the lease fields.
  // Each candidate is claimed conditionally, so two workers cannot both claim the same report.
  const collection = CampaignReport.collection;
  const candidates = await collection
    .find({ campaignId: new mongoose.Types.ObjectId(String(campaignId)), status: 'pending' }, { projection: { _id: 1 } })
    .sort({ index: 1 })
    .limit(limit)
    .toArray();

  if (!candidates.length) return { token: '', reports: [] as any[] };

  const token = randomUUID();
  const leaseExpiresAt = new Date(Date.now() + REPORT_LEASE_MS);
  await collection.bulkWrite(
    candidates.map((candidate: any) => ({
      updateOne: {
        filter: { _id: candidate._id, status: 'pending' },
        update: { $set: { status: 'queued', workerClaimToken: token, leaseExpiresAt, queuedAt: new Date() } },
      },
    })),
    { ordered: false },
  );

  const reports = await collection
    .find({ campaignId: new mongoose.Types.ObjectId(String(campaignId)), status: 'queued', workerClaimToken: token })
    .sort({ index: 1 })
    .toArray();

  return { token, reports };
}

async function renewReportLease(campaignId: any, token: string) {
  if (!token) return;
  await CampaignReport.collection.updateMany(
    { campaignId: new mongoose.Types.ObjectId(String(campaignId)), status: 'queued', workerClaimToken: token },
    { $set: { leaseExpiresAt: new Date(Date.now() + REPORT_LEASE_MS) } },
  );
}

async function releaseClaimedReports(campaignId: any, token: string) {
  if (!token) return;
  await CampaignReport.collection.updateMany(
    { campaignId: new mongoose.Types.ObjectId(String(campaignId)), status: 'queued', workerClaimToken: token },
    { $set: { status: 'pending' }, $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 } },
  );
}

async function recoverExpiredReports(campaignId: any) {
  const now = new Date();
  const result = await CampaignReport.collection.updateMany(
    { campaignId: new mongoose.Types.ObjectId(String(campaignId)), status: 'queued', leaseExpiresAt: { $lt: now } },
    { $set: { status: 'pending' }, $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 } },
  );
  if (result.modifiedCount) {
    console.warn(`[campaign ${campaignId}] Recovered ${result.modifiedCount} expired report lease(s).`);
  }
}

/** `jobId` null = a helper: it only sends, and leaves when `newWork` says a campaign is waiting. */
async function processCampaignLoop(data: any, jobId: any, sending: Sending, newWork?: () => Promise<boolean>): Promise<'paused' | 'finished' | 'stopped' | 'left'> {
  const { campaignId, userId, payerId, PHONE_NUMBER_ID, ACCESS_TOKEN } = data;
  await ensureDbConnected();

  // Legacy queued reports without leases may remain from the previous worker version.
  // Deployment note: stop ALL old worker processes before deploying this version.
  await CampaignReport.collection.updateMany(
    {
      campaignId: new mongoose.Types.ObjectId(String(campaignId)),
      status: 'queued',
      leaseExpiresAt: { $exists: false },
    },
    { $set: { status: 'pending' }, $unset: { workerClaimToken: 1, queuedAt: 1 } },
  );

  const payer: any = await User.findById(payerId).lean();
  if (!payer) {
    console.error(`[campaign ${campaignId}] Payer not found; marking campaign failed.`);
    await Campaign.updateOne({ _id: campaignId }, { $set: { status: 'failed' } });
    return 'stopped';
  }

  let headerFormat = '';
  let commerceOwnerId: string | null | undefined;
  let metaTemplateDef: any = undefined;
  let lastStatusCheck = 0;
  let campaign: any = null;
  let totalApiMs = 0;
  let totalApiRequests = 0;

  while (true) {
    await ensureDbConnected();
    if (Date.now() - lastStatusCheck >= 2000 || !campaign) {
      // The full campaign holds every contact (up to 50,000): read it once, then only its status.
      if (!sending.doc) {
        const doc: any = await Campaign.findById(campaignId).lean();
        if (doc) sending.doc = { ...doc, sendToken: ACCESS_TOKEN };
        campaign = sending.doc;
      } else {
        const now: any = await Campaign.findById(campaignId).select('status').lean();
        if (now) sending.doc.status = now.status;
        campaign = now ? sending.doc : null;
        // Being edited: read the new contents at the next look.
        if (now && ['saved', 'scheduled'].includes(now.status)) sending.doc = null;
      }
      if (sending.left === null) sending.left = await CampaignReport.countDocuments({ campaignId, status: 'pending' });
      lastStatusCheck = Date.now();
      if (newWork && (isSlowed(PHONE_NUMBER_ID) || (await newWork()))) return 'left';
    }
    if (stopping) return 'left';

    if (!campaign) {
      await releaseAnyExpiredAndFinish(campaignId);
      return 'stopped';
    }

    if (!jobId && campaign.status !== 'running') return 'left';

    if (campaign.status === 'paused') {
      await releaseClaimedReportsForCampaign(campaignId);
      // Not 'pending': a waiting paused campaign would be picked again and block the ones behind it.
      await Job.updateOne({ _id: jobId }, { $set: { status: 'paused' }, $unset: { lockedAt: 1 } });
      // Resumed at this very moment: put it back in the line.
      if (await Campaign.exists({ _id: campaignId, status: 'running' })) await Job.updateOne({ _id: jobId, status: 'paused' }, { $set: { status: 'pending' } });
      console.log(`⏸ Campaign ${campaign.name} paused.`);
      return 'paused';
    }

    if (campaign.status === 'stopped' || campaign.status === 'completed' || campaign.status === 'failed') {
      console.log(`⏹ Campaign ${campaign.name} status is ${campaign.status}; exiting.`);
      return 'stopped';
    }

    if (!headerFormat) {
      headerFormat = cleanStr(campaign.templateHeaderFormat || '');
      if (!headerFormat) {
        headerFormat = await fetchTemplateHeaderFormat(
          PHONE_NUMBER_ID,
          ACCESS_TOKEN,
          cleanStr(campaign.templateName).toLowerCase(),
          cleanStr(campaign.languageCode || 'en'),
          cleanStr(campaign.mediaType || 'none'),
        );
        campaign.templateHeaderFormat = headerFormat;
        await Campaign.updateOne({ _id: campaignId }, { $set: { templateHeaderFormat: headerFormat } });
      }
    }

    // Commerce templates (carousel / catalog / multi-product) are filled from their saved setup.
    if (commerceOwnerId === undefined) {
      commerceOwnerId = null;
      for (const ownerId of [String(userId), String(payerId)]) {
        const found = await buildCommerceComponentsForTemplate(ownerId, cleanStr(campaign.templateName), []).catch(() => null);
        if (found) { commerceOwnerId = ownerId; break; }
      }
    }

    // No saved setup: load the definition from Meta so carousels / media headers
    // can fall back to the samples Meta stored when the template was approved.
    if (!commerceOwnerId && metaTemplateDef === undefined) {
      metaTemplateDef = null;
      try {
        const owner: any = await User.findById(userId).lean();
        const wabaIds = [
          resolveWhatsAppCredentials(owner, PHONE_NUMBER_ID).wabaId,
          resolveWhatsAppCredentials(payer, PHONE_NUMBER_ID).wabaId,
        ].filter((id, i, all) => id && all.indexOf(id) === i);
        const name = cleanStr(campaign.templateName).toLowerCase();
        const lang = cleanStr(campaign.languageCode || 'en');
        for (const wabaId of wabaIds) {
          const res = await fetch(
            `https://graph.facebook.com/${META_API_VERSION}/${wabaId}/message_templates?name=${encodeURIComponent(name)}&fields=name,language,components&limit=50`,
            { headers: { Authorization: `Bearer ${ACCESS_TOKEN}` } },
          );
          if (!res.ok) continue;
          const json: any = await res.json();
          const list: any[] = (json?.data || []).filter((t: any) => t.name === name);
          const def = list.find((t) => t.language === lang) || list[0];
          if (def) { metaTemplateDef = def; break; }
        }
      } catch (e: any) {
        console.warn(`[campaign ${campaignId}] template definition lookup failed:`, e?.message || e);
      }
    }

    // Requeue only expired claims. Active reports are protected by their lease heartbeat.
    await recoverExpiredReports(campaignId);

    const claimStartedAt = Date.now();
    const { token, reports } = await claimNext(sending);
    if (sending.left) sending.left = Math.max(0, sending.left - reports.length);

    if (!reports.length) {
      // The campaign's own worker waits for the last messages and closes it.
      if (!jobId) return 'left';
      const [pendingCount, queuedCount] = await Promise.all([
        CampaignReport.countDocuments({ campaignId, status: 'pending' }),
        CampaignReport.countDocuments({ campaignId, status: 'queued' }),
      ]);

      if (pendingCount === 0 && queuedCount === 0) {
        const closed = await Campaign.updateOne(
          { _id: campaignId, status: { $nin: ['paused', 'stopped', 'failed', 'completed'] } },
          { $set: { status: 'completed', completedAt: new Date() } },
        );
        if (!closed.modifiedCount) {
          // Paused, stopped or already completed at this moment: look again.
          campaign = null;
          continue;
        }
        console.log(`✅ Campaign ${campaign.name} fully processed. API requests=${totalApiRequests}, avg API latency=${totalApiRequests ? Math.round(totalApiMs / totalApiRequests) : 0}ms`);
        // The reports worker writes the Google Sheet, so this one is free for the next campaign.
        await handOver('reports', 'campaign-sheet', { campaignId: String(campaignId), userId: String(userId) })
          .catch((e: any) => console.error(`[campaign ${campaignId}] report not handed over:`, e?.message || e));
        return 'finished';
      }

      // Another live claim may still be processing, or the database has not yet observed a lease expiry.
      await sleep(500);
      continue;
    }

    await priceListReady().catch((e: any) => console.error('[prices]', e?.message));
    // Strictly prepaid: this batch is paid now. Not enough left: these people wait, and the campaign is paused.
    const prepaidCost = payer.prepaid ? costOf(payer, campaign.templateCategory || 'MARKETING', reports.map((r: any) => r.phone)) : 0;
    if (prepaidCost > 0 && !(await payBatch(payerId, prepaidCost))) {
      await CampaignReport.updateMany(
        { campaignId, status: 'queued', workerClaimToken: token },
        { $set: { status: 'pending' }, $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 } },
      );
      await Campaign.updateOne({ _id: campaignId, status: 'running' }, { $set: { status: 'paused', scheduleNote: 'Paused: your balance is finished. Add balance, then resume.' } });
      await (await import('../lib/alerts')).addAlert([payerId], {
        key: `campaign-balance:${campaignId}:${Date.now()}`, kind: 'balance', level: 'danger', title: 'A campaign was paused',
        text: `Your balance is not enough to finish "${campaign.name}". Add balance, then resume it.`, link: '/settings#billing',
      }).catch((e: any) => console.error('[prepaid] alert:', e?.message));
      sending.left = null;
      campaign = null;
      continue;
    }

    const leaseHeartbeat = setInterval(() => {
      renewReportLease(campaignId, token).catch((e) => {
        console.error(`[campaign ${campaignId}] report lease heartbeat failed:`, e?.message || e);
      });
    }, REPORT_HEARTBEAT_MS);

    // Who wrote STOP after this campaign was made gets nothing any more. Login codes are not advertising.
    const optedOut = campaign.templateCategory === 'AUTHENTICATION' ? new Set<string>() : await getOptOutSet(String(userId)).catch((e: any) => {
      console.error('[campaign] opted-out list:', e?.message);
      return new Set<string>();
    });

    // "Not too many offers" in Chat Settings; login codes and order messages always go out
    const cap = campaign.templateCategory === 'MARKETING' ? await capOf(String(userId)).catch((e: any) => { console.error('[campaign] offer limit:', e?.message); return null; }) : null;
    const enough = cap ? await hadEnough(cap, reports.map((r: any) => String(r.phone)), String(campaignId)).catch((e: any) => { console.error('[campaign] offer limit:', e?.message); return new Set<string>(); }) : new Set<string>();

    const tc = {
      templateName: cleanStr(campaign.templateName).toLowerCase(),
      languageCode: cleanStr(campaign.languageCode || 'en'),
      templateCategory: campaign.templateCategory,
      generateOtp: campaign.generateOtp,
      otpLength: campaign.otpLength || 4,
      mediaUrl: campaign.mediaUrl,
      // Set when the template is a commerce template (carousel / catalog / MPM).
      commerceOwnerId: commerceOwnerId as string | null,
      metaTemplateDef,
    };

    try {
      const batchStartedAt = Date.now();
      // A batch can contain more reports than the number of simultaneous Meta requests.
      // This helper preserves report order while limiting active sends.
      const outcomes = await mapSettledWithConcurrency(reports, SEND_CONCURRENCY, async (report: any) => {
        const reportStartedAt = Date.now();
        let variables: string[] = [];
        const absoluteIndex = Number(report.index);
        if (isOptedOut(optedOut, String(report.phone).replace(/\D/g, '')))
          return { report, result: { status: 'failed' as const, wamid: null, error: 'Not sent: this person has opted out' }, elapsed: 0, variables };

        if (cap && enough.has(String(report.phone).replace(/\D/g, '')))
          return { report, result: { status: 'failed' as const, wamid: null, error: `Not sent: this person already got ${cap.most} offers in ${cap.days} days` }, elapsed: 0, variables };

        if (campaign.templateCategory === 'AUTHENTICATION') {
          if (campaign.generateOtp || !campaign.mappedVariables?.[absoluteIndex]?.length) {
            const length = campaign.otpLength || 4;
            const min = Math.pow(10, length - 1);
            const max = Math.pow(10, length) - 1;
            // The code is always the first box; ready-made templates can have more, like an amount
            const rest = campaign.mappedVariables?.[absoluteIndex]?.length ? campaign.mappedVariables[absoluteIndex] : (campaign.variables || []);
            variables = [Math.floor(Math.random() * (max - min + 1) + min).toString(), ...rest.slice(1)];
          } else {
            variables = campaign.mappedVariables[absoluteIndex];
          }
        } else {
          variables = campaign.mappedVariables?.[absoluteIndex]?.length
            ? campaign.mappedVariables[absoluteIndex]
            : (campaign.variables || []);
        }

        variables = (Array.isArray(variables) ? variables : []).filter(
          (value: any) => value != null && String(value).trim() !== '',
        );

        // Link click tracking: this person's own links, so we know who clicked.
        const source = { campaignId: campaign._id, reportId: report._id };
        if (campaign.trackLinks && campaign.templateCategory !== 'AUTHENTICATION') {
          variables = await trackVariableLinks(variables, String(report.phone), {
            ...source, phoneNumberId: PHONE_NUMBER_ID, templateName: tc.templateName,
          });
        }
        const linkButtons = await trackedButtonParams(
          PHONE_NUMBER_ID, tc.templateName, tc.languageCode || 'en', String(report.phone), source,
        ).catch((err: any) => {
          console.error('[link tracking] could not prepare buttons:', err?.message);
          return [];
        });

        const result = await metaSenderWorker(
          String(report.phone), variables, tc, ACCESS_TOKEN, PHONE_NUMBER_ID, headerFormat, linkButtons,
        );
        const elapsed = Date.now() - reportStartedAt;
        totalApiMs += elapsed;
        totalApiRequests += 1;
        return { report, result, elapsed, variables };
      });
      const messagesToCreate: any[] = [];
      const reportOps: any[] = [];
      let sent = 0;
      let failed = 0;
      let totalDeducted = 0;
      let apiErrors = 0;

      for (let i = 0; i < outcomes.length; i++) {
        const outcome = outcomes[i];
        const report: any = reports[i];
        const phone = String(report.phone || '').replace(/\+/g, '');

        if (outcome.status === 'rejected') {
          failed++;
          apiErrors++;
          reportOps.push({
            updateOne: {
              filter: { _id: report._id, workerClaimToken: token },
              update: { $set: { status: 'failed', error: 'System error: send task rejected' }, $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 } },
            },
          });
          continue;
        }

        const { result } = outcome.value;
        if (result.status === 'sent') {
          sent++;
          // Charge the recipient's country price (falls back to the category price)
          const price = Number(getPriceForRecipient(payer, campaign.templateCategory || 'MARKETING', report.phone)) || 0;
          totalDeducted += price;
          reportOps.push({
            updateOne: {
              filter: { _id: report._id, workerClaimToken: token },
              update: {
                $set: { status: 'sent', sentWamid: result.wamid, charged: true, chargedAmount: price },
                $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 },
              },
            },
          });
          messagesToCreate.push({
            userId,
            phone,
            text: '',
            direction: 'out',
            messageType: 'template',
            mediaUrl: tc.mediaUrl || null,
            whatsappMessageId: result.wamid,
            status: 'sent',
            templateName: tc.templateName,
            templateLanguage: tc.languageCode,
            // Shown in Live Chat in place of {{1}}, {{2}}… Never keep OTP codes.
            templateVariables: campaign.templateCategory === 'AUTHENTICATION' ? undefined : outcome.value.variables,
            whatsappPhoneNumberId: PHONE_NUMBER_ID,
          });
        } else {
          failed++;
          apiErrors++;
          reportOps.push({
            updateOne: {
              filter: { _id: report._id, workerClaimToken: token },
              update: {
                $set: { status: 'failed', error: result.error || 'Unknown Meta API error' },
                $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 },
              },
            },
          });
        }
      }

      // Persist results in batches. Log failures rather than silently swallowing them.
      if (reportOps.length) {
        // These messages are already with WhatsApp. If the result is not saved they would be sent
        // a second time later, so keep trying through a short database problem.
        for (let attempt = 1; ; attempt++) {
          try {
            const writeResult = await CampaignReport.collection.bulkWrite(reportOps, { ordered: false });
            if (attempt === 1 && writeResult.matchedCount < reportOps.length) {
              console.warn(`[campaign ${campaignId}] ${reportOps.length - writeResult.matchedCount} report updates did not match their claim token.`);
            }
            break;
          } catch (e: any) {
            console.error(`[campaign ${campaignId}] Report bulk write failed (try ${attempt}):`, e?.message || e);
            // Keep any unpersisted reports claimed; their leases will expire and be recovered.
            if (attempt >= 20) throw e;
            await sleep(Math.min(1000 * attempt, 10_000));
          }
        }
      }

      if (messagesToCreate.length) {
        try {
          await Message.insertMany(messagesToCreate, { ordered: false });
        } catch (e: any) {
          console.error(`[campaign ${campaignId}] Message insertMany failed:`, e?.message || e);
        }
      }

      if (totalDeducted > 0) {
        try {
          if (!prepaidCost) await User.updateOne({ _id: payerId }, { $inc: { balance: -Math.round(totalDeducted * 100) / 100 } });
        } catch (e: any) {
          console.error(`[campaign ${campaignId}] Balance deduction failed:`, e?.message || e);
        }
      }
      // Messages that were not sent are not paid
      if (prepaidCost) await giveBack(payerId, prepaidCost - totalDeducted).catch((e: any) => console.error(`[campaign ${campaignId}] Giving back ₹${prepaidCost - totalDeducted} failed:`, e?.message || e));

      try {
        await Campaign.updateOne(
          { _id: campaignId },
          { $inc: { sentCount: sent, failedCount: failed, totalDeducted: Math.round(totalDeducted * 100) / 100 } },
        );
      } catch (e: any) {
        console.error(`[campaign ${campaignId}] Campaign counter update failed:`, e?.message || e);
      }

      countDone('campaign', reports.length);
      const elapsedBatch = outcomes.reduce((sum, outcome) => sum + (outcome.status === 'fulfilled' ? outcome.value.elapsed : 0), 0);
      const batchWallMs = Date.now() - batchStartedAt;
      const actualRate = sent / Math.max(batchWallMs / 1000, 0.001);
      console.log(
        `[campaign ${campaignId}] batch=${reports.length} sent=${sent} failed=${failed} apiErrors=${apiErrors} ` +
        `batchWallMs=${batchWallMs} avgRequestMs=${reports.length ? Math.round(elapsedBatch / reports.length) : 0} ` +
        `successfulSendRate=${actualRate.toFixed(2)}/sec`,
      );
    } finally {
      clearInterval(leaseHeartbeat);
    }

    if (BATCH_PAUSE_MS > 0) await sleep(BATCH_PAUSE_MS);
    sending.batches.push({ n: reports.length, ms: Date.now() - claimStartedAt });
    if (sending.batches.length > 20) sending.batches.shift();
  }
}

async function releaseClaimedReportsForCampaign(campaignId: any) {
  // Release only reports not currently owned by a still-live lease. The active batch's
  // heartbeat will stop when the loop returns; its reports will be recovered on expiry.
  const now = new Date();
  await CampaignReport.collection.updateMany(
    {
      campaignId: new mongoose.Types.ObjectId(String(campaignId)),
      status: 'queued',
      leaseExpiresAt: { $lt: now },
    },
    { $set: { status: 'pending' }, $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 } },
  );
}

async function releaseAnyExpiredAndFinish(campaignId: any) {
  await recoverExpiredReports(campaignId);
}

async function mapSettledWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(Math.floor(concurrency) || 1, items.length || 1));
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = { status: 'fulfilled', value: await mapper(items[index], index) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }));
  return results;
}

function cleanStr(value: any): string {
  if (value == null) return '';
  let result = String(value).trim();
  if (result.startsWith('"') && result.endsWith('"')) result = result.slice(1, -1);
  if (result.startsWith("'") && result.endsWith("'")) result = result.slice(1, -1);
  return result.replace(/\\"/g, '"').replace(/\\'/g, "'");
}

async function metaSenderWorker(
  phone: string,
  variables: string[],
  tc: any,
  token: string,
  phoneNumberId: string,
  headerFormat: string,
  linkButtons: any[] = [],
): Promise<{ status: 'sent' | 'failed'; wamid?: string | null; error?: string }> {
  let components: any[] = buildCampaignComponents(headerFormat, variables, tc.mediaUrl || '');
  if (tc.commerceOwnerId) {
    try {
      const header = components.find((c: any) => c.type === 'header');
      components = (await buildCommerceComponentsForTemplate(tc.commerceOwnerId, tc.templateName, variables, { phoneNumberId, phone, header }))?.components || components;
    } catch (err: any) {
      return { status: 'failed', error: err?.message || 'The template could not be filled in' };
    }
  }
  if (tc.templateCategory === 'AUTHENTICATION' && variables.length) components.push(codeButton(variables[0]));

  if (!tc.commerceOwnerId && tc.metaTemplateDef) {
    try {
      const carousel = buildCarouselComponentsFromMeta(tc.metaTemplateDef, variables);
      if (carousel) components = carousel;
    } catch (err: any) {
      return { status: 'failed', error: err?.message || 'Carousel template has no card media' };
    }
    if (!tc.mediaUrl && !components.some((c: any) => c.type === 'header')) {
      const sampleHeader = sampleHeaderParam(tc.metaTemplateDef);
      if (sampleHeader) components = [sampleHeader, ...components];
    }
  }
  const over = offerOver(components);
  if (over) return { status: 'failed', error: over };
  if (isOffer(components) || components.some((c: any) => c.type === 'carousel')) {
    try {
      components = await uploadComponentMedia(components, phoneNumberId, token);
    } catch (err: any) {
      return { status: 'failed', error: err?.message || 'Carousel card media could not be uploaded' };
    }
  }

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const url = `https://graph.facebook.com/${META_API_VERSION}/${phoneNumberId}/messages`;
  const maxRetries = 3;
  let attempt = 0;

  while (attempt <= maxRetries) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    const startedAt = Date.now();
    try {
      const payload = JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'template',
        template: {
          name: tc.templateName,
          language: { code: tc.languageCode || 'en' },
          components: mergeButtonParams(components, linkButtons),
        },
      });
      const response = await fetch(url, { method: 'POST', headers, body: payload, signal: controller.signal });
      clearTimeout(timeoutId);
      const latency = Date.now() - startedAt;

      let responseData: any = {};
      try { responseData = await response.json(); } catch { /* handled below */ }

      if (response.ok) {
        const wamid = responseData?.messages?.[0]?.id || responseData?.message_id || null;
        if (wamid) {
          if (tc.commerceOwnerId) await rememberPayment(tc.commerceOwnerId, phoneNumberId, phone, tc.templateName, components);
          return { status: 'sent', wamid };
        }
        const message = responseData?.error?.message || 'Meta API returned success without a message ID';
        return { status: 'failed', error: message };
      }

      const errorCode = responseData?.error?.code;
      const errorMessage = responseData?.error?.message || 'Meta API request failed';
      const details = responseData?.error?.error_data?.details || '';

      if (errorCode === 132012 && tc.mediaUrl) {
        const match = String(details).match(/expected\s+(\w+)/i);
        if (match && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(match[1].toUpperCase())) {
          components = buildCampaignComponents(match[1].toUpperCase(), variables, tc.mediaUrl);
          attempt++;
          continue;
        }
      }
      if (errorCode === 132012 && components.some((component: any) => component.type === 'header')) {
        components = components.filter((component: any) => component.type !== 'header');
        attempt++;
        continue;
      }

      // 130429 = this number sends too fast; 80007 = too many calls for the account.
      const tooFast = response.status === 429 || errorCode === 130429 || errorCode === 80007;
      if (tooFast) slowUntil.set(phoneNumberId, Date.now() + 60_000);
      const retryable = tooFast || response.status >= 500;
      if (retryable && attempt < maxRetries) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const backoff = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 30000)
          : Math.min(1000 * (2 ** attempt), 15000);
        console.warn(`[Meta API] retryable status=${response.status} code=${errorCode || 'n/a'} latency=${latency}ms attempt=${attempt + 1}/${maxRetries} wait=${backoff}ms`);
        await sleep(backoff);
        attempt++;
        continue;
      }

      if (response.status === 429 || response.status >= 500) {
        console.error(`[Meta API] retries exhausted status=${response.status} code=${errorCode || 'n/a'} latency=${latency}ms message=${errorMessage}`);
      }
      return { status: 'failed', error: `${response.status}${errorCode ? ` / ${errorCode}` : ''}: ${errorMessage}` };
    } catch (err: any) {
      clearTimeout(timeoutId);
      const retryable = err?.name === 'AbortError' || err instanceof TypeError;
      if (retryable && attempt < maxRetries) {
        const backoff = Math.min(1000 * (2 ** attempt), 15000);
        console.warn(`[Meta API] network/timeout error attempt=${attempt + 1}/${maxRetries}; retrying in ${backoff}ms: ${err?.message || err}`);
        await sleep(backoff);
        attempt++;
        continue;
      }
      return { status: 'failed', error: err?.name === 'AbortError' ? 'Meta API Timeout (30s)' : (err?.message || 'System error') };
    }
  }
  return { status: 'failed', error: 'Retry limit reached' };
}

async function fetchTemplateHeaderFormat(
  phoneNumberId: string,
  accessToken: string,
  templateName: string,
  languageCode: string,
  userProvidedMediaType: string,
): Promise<string> {
  const valid = ['image', 'video', 'document'];
  const fallback = cleanStr(userProvidedMediaType).toLowerCase();
  const baseUrl = `https://graph.facebook.com/${META_API_VERSION}/${phoneNumberId}/message_templates`;
  try {
    let response = await fetch(`${baseUrl}?name=${encodeURIComponent(templateName)}&language=${encodeURIComponent(languageCode)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (response.ok) {
      const data: any = await response.json();
      const template = data?.data?.[0];
      if (template?.components) {
        for (const component of template.components) {
          if (component.type === 'HEADER') return (component.format || 'none').toUpperCase();
        }
      }
    }
    response = await fetch(`${baseUrl}?name=${encodeURIComponent(templateName)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (response.ok) {
      const data: any = await response.json();
      const template = data?.data?.[0];
      if (template?.components) {
        for (const component of template.components) {
          if (component.type === 'HEADER') return (component.format || 'none').toUpperCase();
        }
      }
    }
  } catch (err: any) {
    console.warn('[Meta API] Unable to fetch template header format:', err?.message || err);
  }
  if (valid.includes(fallback)) return fallback.toUpperCase();
  return 'none';
}

function buildCampaignComponents(headerFormat: string, variables: string[], mediaUrl: string): any[] {
  const components: any[] = [];
  const valid = ['image', 'video', 'document'];
  if (valid.includes(String(headerFormat).toLowerCase()) && mediaUrl) {
    const headerType = String(headerFormat).toLowerCase();
    const mediaObject: any = mediaUrl.startsWith('http') ? { link: mediaUrl } : { id: mediaUrl };
    const parameter: any = { type: headerType };
    if (headerType === 'image') parameter.image = mediaObject;
    else if (headerType === 'video') parameter.video = mediaObject;
    else if (headerType === 'document') parameter.document = { ...mediaObject, filename: 'document.pdf' };
    components.push({ type: 'header', parameters: [parameter] });
  }
  if (variables.length) {
    components.push({
      type: 'body',
      parameters: variables.map((value) => ({ type: 'text', text: String(value) })),
    });
  }
  return components;
}

async function generateCountsData(userId: string, page: number, limit: number, cacheKey: string, lockKey: string) {
  try {
    await ensureDbConnected();
    const skip = (page - 1) * limit;
    const campaigns = await Campaign.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId) } },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          name: 1, templateName: 1, templateCategory: 1, variables: 1, mappedVariables: 1, trackLinks: 1,
          generateOtp: 1, otpLength: 1,
          phoneNumbers: { $slice: [{ $ifNull: ['$phoneNumbers', []] }, 15] },
          names: { $slice: [{ $ifNull: ['$names', []] }, 15] },
          additionalFieldsData: { $slice: [{ $ifNull: ['$additionalFieldsData', []] }, 15] },
          mediaUrl: 1, mediaType: 1, languageCode: 1, status: 1, totalMessages: 1,
          totalDeducted: 1, scheduledAt: 1, createdAt: 1, additionalFields: 1,
          sentCount: 1, failedCount: 1, skippedCount: 1, liveStats: 1,
        },
      },
    ]).allowDiskUse(false);

    const fixedCampaigns = campaigns.map((campaign: any) => {
      const stats = campaign.liveStats || {};
      const total = stats.total || 0;
      const read = stats.read || 0;
      const delivered = stats.delivered || 0;
      const sent = stats.sent || 0;
      const failed = stats.failed || 0;
      const invalid = stats.invalid || 0;
      const duplicate = stats.duplicate || 0;
      const processed = read + delivered + sent + failed + invalid + duplicate;
      const pending = Math.max(0, total - processed);
      const progress = total > 0 ? Math.min(100, Math.round(((delivered + read + sent) / total) * 100)) : 0;
      return {
        ...campaign,
        liveStats: { ...stats, pending, deliveredRead: delivered + read, failedInvalid: failed + invalid, progress },
        languageCode: campaign.languageCode || 'en',
        totalDeducted: campaign.totalDeducted || 0,
      };
    });

    const result = { success: true, campaigns: fixedCampaigns, page, limit };
    await Cache.updateOne(
      { key: cacheKey },
      { $set: { value: JSON.stringify(result), expireAt: new Date(Date.now() + 3600 * 1000) } },
      { upsert: true },
    );
    await Cache.deleteOne({ key: lockKey }).catch(() => {});
    return result;
  } catch (error) {
    console.error('❌ Counts generation error:', error);
    await Cache.deleteOne({ key: lockKey }).catch(() => {});
    return { success: false, message: 'Failed to generate counts' };
  }
}

// Restart or stop: let the messages being sent finish and save their result, so nobody gets
// one twice. The campaigns go back in the line and continue at the next start.
async function shutDown() {
  if (stopping) return;
  stopping = true;
  console.log('Main Worker process shutting down...');
  const until = Date.now() + 30_000;
  while (active.size && Date.now() < until) await sleep(100);
  await sleep(500);
  process.exit(0);
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
