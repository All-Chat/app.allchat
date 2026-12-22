/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";

export async function GET(request: Request) {
  try {
    // Simple security key so random people can't trigger it
    const { searchParams } = new URL(request.url);
    if (searchParams.get("key") !== "sync-now") {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    console.log("⏳ Starting background stats sync...");

    // We use your EXACT aggregation logic, but without pagination ($skip/$limit)
    // so it processes ALL campaigns. Then we use $merge to save it back to the DB.
    const result = await Campaign.aggregate([
      {
        $project: {
          // Keep existing fields
          name: 1,
          templateName: 1,
          templateCategory: 1,
          variables: 1,
          mappedVariables: 1,
          generateOtp: 1,
          otpLength: 1,
          phoneNumbers: { $slice: [{ $ifNull: ["$phoneNumbers", []] }, 15] },
          names: { $slice: [{ $ifNull: ["$names", []] }, 15] },
          additionalFieldsData: { $slice: [{ $ifNull: ["$additionalFieldsData", []] }, 15] },
          mediaUrl: 1,
          mediaType: 1,
          languageCode: 1,
          status: 1,
          totalMessages: 1,
          totalDeducted: 1,
          scheduledAt: 1, scheduleNote: 1,
          createdAt: 1,
          additionalFields: 1,

          // Calculate live stats
          liveStats: {
            $let: {
              vars: {
                counts: {
                  $reduce: {
                    input: { $ifNull: ["$reportData", []] },
                    initialValue: {
                      replied: 0,
                      read: 0,
                      delivered: 0,
                      sent: 0,
                      failed: 0,
                      invalid: 0,
                      duplicate: 0,
                    },
                    in: {
                      $let: {
                        vars: {
                          status: { $toLower: { $ifNull: ["$$this.status", ""] } },
                          hasReply: {
                            $or: [
                              { $ne: [{ $ifNull: ["$$this.reply", ""] }, ""] },
                              {
                                $gt: [
                                  {
                                    $size: {
                                      $filter: {
                                        input: { $ifNull: ["$$this.replies", []] },
                                        as: "rep",
                                        cond: { $ne: ["$$rep", ""] },
                                      },
                                    },
                                  },
                                  0,
                                ],
                              },
                            ],
                          },
                        },
                        in: {
                          replied: { $add: ["$$value.replied", { $cond: ["$$hasReply", 1, 0] }] },
                          read: { $add: ["$$value.read", { $cond: [{ $eq: ["$$status", "read"] }, 1, 0] }] },
                          delivered: { $add: ["$$value.delivered", { $cond: [{ $eq: ["$$status", "delivered"] }, 1, 0] }] },
                          sent: { $add: ["$$value.sent", { $cond: [{ $eq: ["$$status", "sent"] }, 1, 0] }] },
                          failed: { $add: ["$$value.failed", { $cond: [{ $eq: ["$$status", "failed"] }, 1, 0] }] },
                          invalid: { $add: ["$$value.invalid", { $cond: [{ $eq: ["$$status", "invalid"] }, 1, 0] }] },
                          duplicate: { $add: ["$$value.duplicate", { $cond: [{ $eq: ["$$status", "duplicate"] }, 1, 0] }] },
                        },
                      },
                    },
                  },
                },
              },
              in: {
                total: { $ifNull: ["$totalMessages", 0] },
                replied: "$$counts.replied",
                read: "$$counts.read",
                delivered: "$$counts.delivered",
                sent: "$$counts.sent",
                failed: "$$counts.failed",
                invalid: "$$counts.invalid",
                duplicate: "$$counts.duplicate",
              },
            },
          },
        },
      },
      {
        // 🚀 SAVE BACK TO DB: Map the calculated liveStats into the `stats` field
        $project: {
          stats: {
            replied: "$liveStats.replied",
            read: "$liveStats.read",
            delivered: "$liveStats.delivered",
            sent: "$liveStats.sent",
            failed: "$liveStats.failed",
            invalid: "$liveStats.invalid",
            duplicate: "$liveStats.duplicate",
          }
        }
      },
      {
        // 🚀 MERGE: Write this new `stats` object directly into the existing documents
        $merge: {
          into: "campaigns",
          on: "_id",
          whenMatched: "merge", // Merges the new stats field into the document
          whenNotMatched: "discard"
        }
      }
    ]);

    console.log("✅ Background stats sync completed!");

    return NextResponse.json({
      success: true,
      message: "Stats have been calculated and saved to the database successfully!",
      processed: result.length
    });

  } catch (error: any) {
    console.error("❌ Sync Stats Error:", error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}