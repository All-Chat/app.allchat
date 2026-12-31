/** Writes a finished campaign's report to the user's Google Sheet. Done by the reports worker. */
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import { sheetRow } from "@/lib/report-rows";
import { syncCampaignToGoogleSheet } from "@/lib/googleSheetSync";

export async function writeCampaignSheet(campaignId: string, userId: string) {
  const campaign = await Campaign.findById(campaignId).select("name additionalFields").lean();
  const additionalFields: string[] = campaign?.additionalFields || [];
  const reports = await CampaignReport.find({ campaignId }).select("name phone status error replies reply tags additionalData deliveredAt readAt repliedAt replyTimes -_id").lean();
  const reportData = reports.map((r) => sheetRow(r, additionalFields));
  try {
    await syncCampaignToGoogleSheet(userId, { name: campaign?.name || "Campaign", reportData, additionalFields });
  } catch (e) {
    // Usual reason: the user has no Google Sheet set up
    console.warn(`[campaign ${campaignId}] Google Sheets sync:`, (e as Error)?.message || e);
  }
}
