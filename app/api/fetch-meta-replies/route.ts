/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextResponse } from "next/server";

import { connectDB } from "@/lib/mongodb";

import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";

export async function GET() {
  try {
    await connectDB();

    console.log("========================================");
    console.log("FORCE CAMPAIGN STATS UPDATE");
    console.log("========================================");

    const campaigns = await Campaign.find({})
      .select("_id name stats sentCount failedCount totalMessages")
      .lean();

    const results: any[] = [];

    let campaignsUpdated = 0;
    let totalReports = 0;

    for (const campaign of campaigns) {
      const campaignId = campaign._id;

      /*
       * Get ALL reports for this campaign.
       */
      const reports = await CampaignReport.find({
        campaignId,
      })
        .select(
          "_id status phone sentWamid deliveredAt readAt repliedAt"
        )
        .lean();

      totalReports += reports.length;

      /*
       * -----------------------------------------
       * COUNTERS
       * -----------------------------------------
       *
       * IMPORTANT:
       * We count the MongoDB STATUS only.
       *
       * repliedAt is NOT used to calculate replies.
       *
       * This prevents old/stale repliedAt values
       * from inflating your reply count.
       */

      let sent = 0;
      let delivered = 0;
      let read = 0;
      let replied = 0;
      let failed = 0;
      let invalid = 0;
      let duplicate = 0;

      /*
       * -----------------------------------------
       * PROCESS EVERY REPORT EXACTLY ONCE
       * -----------------------------------------
       */

      for (const report of reports) {
        const status = String(report.status || "")
          .trim()
          .toLowerCase();

        /*
         * SENT
         *
         * Anything with a WAMID is considered sent.
         *
         * But count the report only once.
         */
        if (
          report.sentWamid ||
          status === "sent" ||
          status === "delivered" ||
          status === "read" ||
          status === "replied"
        ) {
          sent++;
        }

        /*
         * DELIVERED
         *
         * Only count the actual status.
         */
        if (
          status === "delivered" ||
          status === "read"
        ) {
          delivered++;
        }

        /*
         * READ
         *
         * Only actual read status.
         */
        if (status === "read") {
          read++;
        }

        /*
         * REPLIED
         *
         * ONLY status === replied.
         *
         * repliedAt is deliberately NOT used.
         */
        if (status === "replied") {
          replied++;
        }

        /*
         * FAILED
         */
        if (
          status === "failed" ||
          status === "error"
        ) {
          failed++;
        }

        /*
         * INVALID
         */
        if (status === "invalid") {
          invalid++;
        }

        /*
         * DUPLICATE
         */
        if (status === "duplicate") {
          duplicate++;
        }
      }

      /*
       * -----------------------------------------
       * SAFETY
       * -----------------------------------------
       *
       * Delivered/read/replied are necessarily
       * sent.
       */

      sent = Math.max(
        sent,
        delivered,
        read,
        replied
      );

      /*
       * Don't allow counters above total reports.
       */

      sent = Math.min(
        sent,
        reports.length
      );

      delivered = Math.min(
        delivered,
        reports.length
      );

      read = Math.min(
        read,
        reports.length
      );

      replied = Math.min(
        replied,
        reports.length
      );

      failed = Math.min(
        failed,
        reports.length
      );

      invalid = Math.min(
        invalid,
        reports.length
      );

      duplicate = Math.min(
        duplicate,
        reports.length
      );

      /*
       * -----------------------------------------
       * OLD VALUES
       * -----------------------------------------
       */

      const oldStats = {
        sent: campaign.stats?.sent ?? 0,
        delivered: campaign.stats?.delivered ?? 0,
        read: campaign.stats?.read ?? 0,
        replied: campaign.stats?.replied ?? 0,
        failed: campaign.stats?.failed ?? 0,
        invalid: campaign.stats?.invalid ?? 0,
        duplicate: campaign.stats?.duplicate ?? 0,
      };

      /*
       * -----------------------------------------
       * FORCE UPDATE MONGODB
       * -----------------------------------------
       */

      const updateResult =
        await Campaign.updateOne(
          {
            _id: campaignId,
          },
          {
            $set: {
              /*
               * Campaign stats.
               */
              "stats.sent": sent,
              "stats.delivered": delivered,
              "stats.read": read,
              "stats.replied": replied,
              "stats.failed": failed,
              "stats.invalid": invalid,
              "stats.duplicate": duplicate,

              /*
               * Existing top-level fields.
               */
              sentCount: sent,
              failedCount: failed,
              totalMessages: reports.length,
            },
          }
        );

      /*
       * -----------------------------------------
       * VERIFY THE UPDATE
       * -----------------------------------------
       *
       * Read the campaign again immediately
       * after updating it.
       */

      const updatedCampaign =
        await Campaign.findById(campaignId)
          .select(
            "_id name stats sentCount failedCount totalMessages"
          )
          .lean();

      campaignsUpdated++;

      /*
       * -----------------------------------------
       * RESULT
       * -----------------------------------------
       */

      const result = {
        campaignId: String(campaignId),

        name: campaign.name,

        totalReports: reports.length,

        oldStats,

        calculatedStats: {
          sent,
          delivered,
          read,
          replied,
          failed,
          invalid,
          duplicate,
        },

        databaseAfterUpdate: {
          stats: updatedCampaign?.stats ?? null,

          sentCount:
            updatedCampaign?.sentCount ?? null,

          failedCount:
            updatedCampaign?.failedCount ?? null,

          totalMessages:
            updatedCampaign?.totalMessages ?? null,
        },

        mongoUpdate: {
          matchedCount:
            updateResult.matchedCount,

          modifiedCount:
            updateResult.modifiedCount,
        },
      };

      results.push(result);

      /*
       * -----------------------------------------
       * LOG
       * -----------------------------------------
       */

      console.log(
        "========================================"
      );

      console.log(
        `Campaign: ${campaign.name}`
      );

      console.log(
        "Reports:",
        reports.length
      );

      console.log(
        "OLD:",
        oldStats
      );

      console.log(
        "NEW:",
        {
          sent,
          delivered,
          read,
          replied,
          failed,
          invalid,
          duplicate,
        }
      );

      console.log(
        "MongoDB:",
        {
          matchedCount:
            updateResult.matchedCount,

          modifiedCount:
            updateResult.modifiedCount,
        }
      );

      console.log(
        "========================================"
      );
    }

    /*
     * -----------------------------------------
     * FINAL RESPONSE
     * -----------------------------------------
     */

    return NextResponse.json({
      success: true,

      message:
        "Campaign statistics FORCE UPDATED from CampaignReport.",

      source:
        "CampaignReport.status",

      important:
        "Reply count is based ONLY on status === replied. repliedAt is ignored.",

      summary: {
        campaignsFound: campaigns.length,

        campaignsUpdated,

        totalReportsProcessed: totalReports,
      },

      campaigns: results,
    });
  } catch (error: any) {
    console.error(
      "FORCE CAMPAIGN UPDATE ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        message:
          error?.message ||
          "Failed to force update campaign statistics.",

        error:
          process.env.NODE_ENV === "development"
            ? error?.stack
            : undefined,
      },
      {
        status: 500,
      }
    );
  }
}