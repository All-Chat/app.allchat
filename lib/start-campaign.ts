/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Starts a campaign. Used by the Start button (app/api/campaigns/start) and by the
 * scheduler (workers/utilityWorker.ts), which has no login and so calls this directly.
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import User from "@/models/User";
import { getPriceForRecipient } from "@/lib/billing";
import { priceListReady } from "@/lib/price-list";
import { planOver } from "@/lib/plan-over";
import { missingBalance } from "@/lib/prepaid";
import { campaignQueue, Job } from "@/lib/queue";
import { campaignNumber, checkCampaign } from "@/lib/message-limit";

/** A scheduled campaign this late (server was off, for example) is not sent by itself any more. */
const TOO_LATE_MS = 60 * 60 * 1000;

export type StartReply = { status: number; body: { success: boolean; message: string; [key: string]: any } };
const reply = (status: number, body: StartReply["body"]): StartReply => ({ status, body });

function cleanStr(val: any): string {
  if (val == null) return "";
  let s = String(val).trim();
  if (s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1);
  if (s.startsWith("'") && s.endsWith("'")) s = s.slice(1, -1);
  s = s.replace(/\\"/g, '"').replace(/\\'/g, "'");
  return s;
}

export const releaseInterrupted = (campaignId: string) =>
  CampaignReport.collection.updateMany(
    { campaignId: new mongoose.Types.ObjectId(campaignId), status: "queued", leaseExpiresAt: { $not: { $gt: new Date() } } },
    { $set: { status: "pending" }, $unset: { workerClaimToken: 1, leaseExpiresAt: 1, queuedAt: 1 } },
  );

export async function startCampaign(campaignId: string, userId: string, scheduled = false): Promise<StartReply> {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign || campaign.userId.toString() !== userId)
    return reply(404, { success: false, message: "Not found" });

  if (["completed", "stopped"].includes(campaign.status)) {
    return reply(200, { success: true, message: "Campaign already completed or stopped." });
  }

  const user = await User.findById(userId);
  if (!user) return reply(404, { success: false, message: "User not found" });
  let payer = user;
  if (user.parentTenantId) {
    const p = await User.findOne({ tenantId: user.parentTenantId });
    if (p) payer = p;
  }

  // Nobody is logged in for a scheduled start, so apply the same account rules as the login page.
  if (scheduled && [user, payer].some((u: any) => u.accountStatus === "suspended" || planOver(u)))
    return reply(403, { success: false, message: "The account is suspended or its plan has ended." });

  let exPhone = "";
  if (campaign.senderPhoneId) {
    const n = user.whatsappNumbers?.find((n: any) => n._id?.toString() === campaign.senderPhoneId);
    exPhone = n?.whatsappPhoneNumberId || campaign.senderPhoneId;
  }

  let PHONE_NUMBER_ID = cleanStr(exPhone || "");
  let ACCESS_TOKEN = "";
  if (user?.whatsappNumbers?.length > 0) {
    const m = user.whatsappNumbers.find((n: any) =>
      n.whatsappPhoneNumberId === PHONE_NUMBER_ID ||
      n.phoneNumberId === PHONE_NUMBER_ID ||
      n.id === PHONE_NUMBER_ID ||
      n._id?.toString() === PHONE_NUMBER_ID
    );
    if (m) ACCESS_TOKEN = m.whatsappAccessToken || "";
  }
  if (!ACCESS_TOKEN && payer?.whatsappNumbers?.length > 0) {
    const m = payer.whatsappNumbers.find((n: any) =>
      n.whatsappPhoneNumberId === PHONE_NUMBER_ID ||
      n.phoneNumberId === PHONE_NUMBER_ID ||
      n.id === PHONE_NUMBER_ID ||
      n._id?.toString() === PHONE_NUMBER_ID
    );
    if (m) ACCESS_TOKEN = m.whatsappAccessToken || "";
  }
  if (!ACCESS_TOKEN)
    ACCESS_TOKEN = user?.whatsappAccessToken || payer?.whatsappAccessToken || process.env.META_ACCESS_TOKEN || "";
  if (!PHONE_NUMBER_ID)
    PHONE_NUMBER_ID = user?.whatsappPhoneNumberId || payer?.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || "";

  if (!PHONE_NUMBER_ID || !ACCESS_TOKEN)
    return reply(400, { success: false, message: "WhatsApp credentials not configured." });

  const cat = (campaign.templateCategory || "MARKETING").toUpperCase().trim();
  // Each message is charged by its recipient's country; check the balance against the first one
  await priceListReady();
  const bPrice = getPriceForRecipient(payer, cat, campaign.phoneNumbers?.[0]);

  if (bPrice > 0 && (payer.balance || 0) < bPrice)
    return reply(402, { success: false, message: `Insufficient balance.` });
  const missing = await missingBalance(payer, campaign);
  if (missing) return reply(402, { success: false, message: missing });

  // Not enough of WhatsApp's daily limit left: Meta would reject the rest, so don't start.
  const limitNumber = campaignNumber(campaign, user, payer);
  if (limitNumber) {
    const limit = await checkCampaign(campaign, limitNumber).catch((e: any) => {
      console.error("[campaign start] limit check failed:", e?.message);
      return null; // never stop sending because the check itself broke
    });
    if (limit?.status === "over") return reply(409, { success: false, code: "DAILY_LIMIT", message: limit.message, check: limit });
  }

  // A scheduled start only goes ahead if it is still scheduled, so it can never start twice.
  const claimed = await Campaign.updateOne(
    scheduled ? { _id: campaignId, status: "scheduled", scheduledAt: campaign.scheduledAt } : { _id: campaignId },
    { $set: { status: "running", whatsappPhoneNumberId: PHONE_NUMBER_ID, pricePerMessage: bPrice, scheduleNote: "" } }
  );
  if (scheduled && !claimed.matchedCount) return reply(200, { success: true, message: "Already started or changed." });

  // ✅ Ensure ALL phone numbers have a CampaignReport document
  const existingReports = await CampaignReport.find({ campaignId }).select("phone").lean();
  const existingPhones = new Set(existingReports.map(r => r.phone));
  
  const missingReports: any[] = [];
  campaign.phoneNumbers.forEach((phone: any, index: string | number) => {
    if (!existingPhones.has(phone)) {
      missingReports.push({
        campaignId: campaign._id,
        userId: campaign.userId,
        index: index,
        phone,
        name: campaign.names?.[index] || "",
        additionalData: campaign.additionalFieldsData?.[index] || [],
        status: "pending",
      });
    }
  });

  if (missingReports.length > 0) {
    try {
      await CampaignReport.insertMany(missingReports, { ordered: false });
    } catch (err: any) {
      if (err.code !== 11000) console.error("Error inserting missing reports:", err.message);
    }
  }

  // Put interrupted messages back, but not the ones a worker is sending right now (it holds a
  // live lease), or those people would get the message twice.
  await releaseInterrupted(campaignId);

  // ✅ CRITICAL FIX: Create only ONE master job. The worker will loop inside this job.
  // Delete any old master jobs first
  await Job.deleteMany({ queue: "campaign-processing", "data.campaignId": campaignId });
  
  await campaignQueue.add('process-campaign', {
    campaignId,
    userId,
    payerId: payer._id.toString(),
    PHONE_NUMBER_ID,
    ACCESS_TOKEN,
    pricePerMessage: bPrice,
  });

  return reply(200, { success: true, message: "Campaign started in background queue!" });
}

/** Puts a scheduled campaign back to "saved" with the reason, so the person can press Start. */
async function cancelSchedule(c: any, reason: string) {
  await Campaign.updateOne({ _id: c._id, status: "scheduled", scheduledAt: c.scheduledAt }, { $set: { status: "saved", scheduleNote: reason } });
  console.log(`[schedule] campaign ${c._id} not started: ${reason}`);
}

/** Starts every scheduled campaign whose time has come. Returns how many started. */
export async function runDueCampaigns(): Promise<number> {
  await connectDB();
  const due: any[] = await Campaign.find({ status: "scheduled", scheduledAt: { $ne: null, $lte: new Date() } })
    .select("userId scheduledAt")
    .sort({ scheduledAt: 1 })
    .lean();
  let started = 0;
  for (const c of due) {
    const id = String(c._id);
    try {
      if (Date.now() - new Date(c.scheduledAt).getTime() > TOO_LATE_MS) {
        await cancelSchedule(c, "It could not start at its scheduled time. Press Start to send it now.");
        continue;
      }
      const res = await startCampaign(id, String(c.userId), true);
      if (res.body.success) started++;
      else await cancelSchedule(c, res.body.message);
    } catch (err: any) {
      // A passing problem (database busy): leave it scheduled, the next check tries again.
      console.error(`[schedule] campaign ${id} failed to start:`, err?.message || err);
      const queued = await Job.exists({ queue: "campaign-processing", "data.campaignId": id }).catch(() => true);
      if (!queued) await Campaign.updateOne({ _id: id, status: "running" }, { $set: { status: "scheduled" } }).catch(() => {});
    }
  }
  return started;
}
