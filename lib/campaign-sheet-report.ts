/** Writes a finished campaign's report to the user's Google Sheet. Done by the reports worker. */
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import { syncCampaignToGoogleSheet } from "@/lib/googleSheetSync";

export async function writeCampaignSheet(campaignId: string, userId: string) {
  const campaign = await Campaign.findById(campaignId).select("name").lean();
  const reportData = await CampaignReport.find({ campaignId }).select("name phone status error replies reply tags additionalData -_id").lean();
  try {
    await syncCampaignToGoogleSheet(userId, { name: campaign?.name || "Campaign", reportData });
  } catch (e) {
    // Usual reason: the user has no Google Sheet set up
    console.warn(`[campaign ${campaignId}] Google Sheets sync:`, (e as Error)?.message || e);
  }
}
