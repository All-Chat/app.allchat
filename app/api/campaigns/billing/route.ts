/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import { NO_STATS, readCampaignStats } from "@/lib/campaign-stats";
import User from "@/models/User";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPriceForRecipient } from "@/lib/billing";
import { priceListReady } from "@/lib/price-list";
import { Job } from "@/lib/queue";

/** A free worker takes a new campaign within a second or two. */
const WAITING_AFTER_MS = 4000;

export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false }, { status: 401 });

    await priceListReady();
    const PRICE_FIELDS = "usesPriceList enabledCountries priceMarketing priceUtility priceAuthentication pricePerMessage parentTenantId resellerId";
    let user: any = await User.findById(userId).select(PRICE_FIELDS).lean();
    if (!user) return NextResponse.json({ success: false }, { status: 404 });
    // Sub-users are charged at their main account's prices
    if (user.parentTenantId) user = (await User.findOne({ tenantId: user.parentTenantId }).select(PRICE_FIELDS).lean()) || user;

    const campaigns = await Campaign.find({ userId }).sort({ createdAt: -1 })
      .select({ _id: 1, name: 1, templateName: 1, templateCategory: 1, status: 1, totalMessages: 1, sentCount: 1, failedCount: 1, totalDeducted: 1, pricePerMessage: 1, scheduledAt: 1, scheduleNote: 1, createdAt: 1, updatedAt: 1, startedAt: 1, completedAt: 1, liveStats: 1, phoneNumbers: { $slice: 1 } })
      .lean();

    const { stats: statsMap, refreshing } = await readCampaignStats(campaigns as any[]);

    // Started, but every worker is busy: the card tells the user to wait
    const running = campaigns.filter((c: any) => c.status === "running").map((c: any) => String(c._id));
    const line: any[] = running.length
      ? await Job.find({ queue: "campaign-processing", status: "pending", "data.campaignId": { $in: running }, createdAt: { $lt: new Date(Date.now() - WAITING_AFTER_MS) } }).select("data.campaignId").lean()
      : [];
    const waiting = new Set(line.map((j) => String(j.data?.campaignId)));

    const mappedCampaigns = campaigns.map((c: any) => {
      const rawCategory = String(c.templateCategory || "").trim().toUpperCase();
      const category = rawCategory === "UTILITY" || rawCategory === "AUTHENTICATION" ? rawCategory : "MARKETING";
      // Same rule as the actual charge: the recipient's country price, else the category price
      const currentPrice = getPriceForRecipient(user, category, c.phoneNumbers?.[0]);

      const stats = statsMap.get(String(c._id)) || NO_STATS;
      const docCount = stats.docCount || 0;
      const totalMessages = c.totalMessages || docCount || 0;

      const sent = stats.sent || 0;
      const delivered = stats.delivered || 0;
      const read = stats.read || 0;
      const replied = stats.replied || 0;
      const failed = stats.failed || 0;
      const invalid = stats.invalid || 0;
      const duplicate = stats.duplicate || 0;

      const processed = sent + delivered + read + replied + failed + invalid + duplicate;
      const pending = Math.max(0, totalMessages - processed);

      const finalLiveStats = { total: totalMessages, sent, delivered, read, replied, failed, invalid, pending, duplicate };

      let finalStatus = c.status || "saved";
      if (finalLiveStats.pending === 0 && finalLiveStats.total > 0 && (finalStatus === "running" || finalStatus === "paused")) {
        Campaign.updateOne({ _id: c._id }, { $set: { status: "completed", completedAt: new Date() } }).catch(() => {});
        finalStatus = "completed";
      }

      // ✅ CRITICAL FIX: Use the exact totalCharged amount from the aggregation. This is already Net (Spend - Refunds).
      const finalTotalDeducted = Number(stats.charged || 0);

      return { ...c, status: finalStatus, currentPrice, waiting: finalStatus === "running" && waiting.has(String(c._id)), totalDeducted: finalTotalDeducted, liveStats: finalLiveStats };
    });

    return NextResponse.json({ success: true, campaigns: mappedCampaigns, refreshing });
  } catch (error) {
    console.error("Error in campaign billing:", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
