/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { LIMIT_RESOURCES, firstLimit, getNextResetDate, type LimitResource } from "@/lib/limitResources";

export { LIMIT_RESOURCES, type LimitResource };

const PERIODIC = new Set(["day", "month", "year"]);

function isUnlimited(limit: any) {
  return !limit || limit.period === "unlimited" || limit.max === -1;
}

/** Bring a usage entry up to date: reset it when its window has passed, and give periodic limits a reset date. */
function normalizeUsage(usage: any, limit: any): { count: number; resetAt: Date | null; changed: boolean } {
  let count = usage?.count || 0;
  let resetAt: Date | null = usage?.resetAt ? new Date(usage.resetAt) : null;
  let changed = false;

  if (PERIODIC.has(limit?.period)) {
    if (resetAt && new Date() > resetAt) {
      count = 0;
      resetAt = getNextResetDate(limit.period);
      changed = true;
    } else if (!resetAt) {
      resetAt = getNextResetDate(limit.period);
      changed = true;
    }
  }
  return { count, resetAt, changed };
}

export interface LimitCheckResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  period: string;
  currentUsage: number;
  message?: string;
}

const LABELS: Record<string, string> = {
  optNumbers: "opted-out numbers",
  testMessages: "test messages",
  whatsappNumbers: "WhatsApp numbers",
  aiAgents: "AI agents",
  dripCampaigns: "drip campaigns",
  scheduledCampaigns: "planned campaigns",
  sheetSyncs: "sheet configurations",
  sheetCampaigns: "sheet campaigns",
  leadTypes: "lead types",
  smartQrs: "Smart QR codes",
  webWidgets: "website chat widgets",
  telegramBroadcasts: "Telegram broadcasts",
  customFields: "custom fields",
  socialAccounts: "connected Pages / Instagram accounts",
  socialPosts: "social posts",
  socialReplies: "inbox and comment replies",
  messengerOffers: "Messenger offers",
  messengerUpdates: "Messenger updates",
  metaAdCampaigns: "Meta ad campaigns",
  leadWhatsApp: "Lead Ads WhatsApp messages",
  voiceNotes: "voice notes",
  scheduledMessages: "send later messages",
  paymentLinks: "payment links",
  whatsappAlerts: "WhatsApp alerts",
  chatDownloads: "chat downloads",
  chatShares: "locations and contact cards",
  chatRatings: "rating requests",
  loyaltyMembers: "loyalty customers",
  shortLinks: "short links",
  workflowTests: "workflow tests",
  autoShare: "shared chats",
  chatButtons: "messages with buttons",
  chatForwards: "forwarded messages",
  chatSnoozes: "chats for later",
  aiTextFixes: "AI text improvements",
  ticketAlerts: "late ticket alerts",
  phoneDevices: "devices with alerts",
  dailySummaries: "daily summaries",
  teamRights: "rights for team members",
  repeatCampaigns: "repeating campaigns",
  customerCap: "the offer limit per customer",
  messageAlerts: "new message alerts",
  awayMessages: "away messages",
  tickets: "tickets",
  quotations: "quotations",
  outgoingCalls: "WhatsApp calls to customers",
  whatsappForms: "WhatsApp forms",
  metaFlows: "WhatsApp flows",
  libraryTemplates: "library templates",
  offerTemplates: "limited-time offers",
  templateGroups: "template groups",
  apiCalls: "REST API calls",
  apiKeys: "REST API keys",
  abTests: "campaign tests",
  leadAlerts: "new lead alerts",
  aiSources: "PDFs and websites for AI",
  aiReplies: "AI replies on WhatsApp",
  aiTokenBuys: "purchases of AI tokens",
  aiSocialReplies: "AI replies on Instagram and Facebook",
  aiVoiceNotes: "voice notes read by AI",
  commentWorkflows: "Instagram and Facebook workflow messages",
};

export async function checkLimit(userId: string, resource: LimitResource): Promise<LimitCheckResult> {
  await connectDB();
  const user = await User.findById(userId);
  if (!user) return { allowed: false, remaining: 0, limit: 0, period: "unlimited", currentUsage: 0, message: "User not found" };

  const limit = (user as any).limits?.[resource] || firstLimit(resource);
  const rawUsage = (user as any).usage?.[resource];

  if (isUnlimited(limit)) {
    return { allowed: true, remaining: Infinity, limit: -1, period: "unlimited", currentUsage: rawUsage?.count || 0 };
  }

  const usage = normalizeUsage(rawUsage, limit);
  if (usage.changed) {
    await User.updateOne(
      { _id: user._id },
      { $set: { [`usage.${resource}`]: { count: usage.count, resetAt: usage.resetAt } } }
    );
  }

  const maxAllowed = limit.max || 0;
  const remaining = Math.max(0, maxAllowed - usage.count);
  const allowed = usage.count < maxAllowed;
  const label = LABELS[resource] || resource;
  const per = limit.period === "total" ? "in total" : `per ${limit.period}`;

  return {
    allowed,
    remaining,
    limit: maxAllowed,
    period: limit.period,
    currentUsage: usage.count,
    message: allowed ? undefined : maxAllowed === 0 ? `Your plan does not include ${label}. Contact your admin to add it.` : `Limit reached: you can use ${maxAllowed} ${label} ${per} (used ${usage.count}). Contact your admin to increase it.`,
  };
}

/**
 * Route helper: returns a 429 response when the limit is reached, otherwise null.
 * Usage: `const blocked = await limitGuard(userId, "products"); if (blocked) return blocked;`
 */
export async function limitGuard(userId: string, resource: LimitResource): Promise<NextResponse | null> {
  const r = await checkLimit(userId, resource);
  if (r.allowed) return null;
  return NextResponse.json(
    { success: false, error: r.message, message: r.message, limitReached: true, limit: r.limit, period: r.period, currentUsage: r.currentUsage },
    { status: 429 }
  );
}

/** Count one more use. Always counted (also when unlimited) so the admin can see how many times a feature was used. */
export async function incrementUsage(userId: string, resource: LimitResource, count: number = 1): Promise<void> {
  try {
    await connectDB();
    const user = await User.findById(userId).select("limits usage").lean();
    if (!user) return;
    const limit = (user as any).limits?.[resource] || firstLimit(resource);
    const usage = normalizeUsage((user as any).usage?.[resource], limit);
    await User.updateOne(
      { _id: (user as any)._id },
      { $set: { [`usage.${resource}`]: { count: usage.count + count, resetAt: usage.resetAt } } }
    );
  } catch (err) {
    console.error(`[limits] incrementUsage(${resource}) failed:`, err);
  }
}

export async function decrementUsage(userId: string, resource: LimitResource, count: number = 1): Promise<void> {
  try {
    await connectDB();
    await User.updateOne({ _id: userId }, { $inc: { [`usage.${resource}.count`]: -count } });
    await User.updateOne({ _id: userId, [`usage.${resource}.count`]: { $lt: 0 } }, { $set: { [`usage.${resource}.count`]: 0 } });
  } catch (err) {
    console.error(`[limits] decrementUsage(${resource}) failed:`, err);
  }
}

export async function getUserLimitsAndUsage(userId: string) {
  await connectDB();
  const user = await User.findById(userId).lean();
  if (!user) return null;

  const limits = (user as any).limits || {};
  const usageAll = (user as any).usage || {};
  const result: Record<string, any> = {};

  for (const resource of LIMIT_RESOURCES) {
    const limit = limits[resource] || firstLimit(resource);
    const u = normalizeUsage(usageAll[resource], limit);
    const unlimited = isUnlimited(limit);
    result[resource] = {
      limit,
      usage: { count: u.count, resetAt: u.resetAt },
      remaining: unlimited ? Infinity : Math.max(0, limit.max - u.count),
      allowed: unlimited || u.count < limit.max,
    };
  }
  return result;
}
