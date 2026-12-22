/* eslint-disable @typescript-eslint/no-explicit-any */
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";

/** WhatsApp message id -> the values its template boxes were sent with (null = not known). */
const cache = new Map<string, string[] | null>();

/**
 * Older campaign messages did not save what was filled in {{1}}, {{2}}…, so read it back from the campaign.
 * Only call with messages the user may already see.
 */
export async function sentVariables(messages: any[]): Promise<Map<string, string[]>> {
  const ids: string[] = messages
    .filter((m) => m.templateName && !m.templateBodyText && !m.templateVariables?.length && m.whatsappMessageId)
    .map((m) => String(m.whatsappMessageId));
  const missing = ids.filter((id) => !cache.has(id));
  if (missing.length) {
    try {
      const reports: any[] = await CampaignReport.find({ sentWamid: { $in: missing } }).select("sentWamid campaignId index").lean();
      const byCampaign = new Map<string, any[]>();
      for (const r of reports) byCampaign.set(String(r.campaignId), [...(byCampaign.get(String(r.campaignId)) || []), r]);
      const found = new Map<string, string[] | null>();
      await Promise.all(
        [...byCampaign.values()].map(async (rows) => {
          const [c]: any[] = await Campaign.aggregate([
            { $match: { _id: rows[0].campaignId } },
            {
              $project: {
                variables: 1,
                templateCategory: 1,
                // Only these people's values: a campaign can hold 100,000 of them.
                rows: { $map: { input: rows.map((r) => r.index), as: "i", in: { $arrayElemAt: [{ $ifNull: ["$mappedVariables", []] }, "$$i"] } } },
              },
            },
          ]);
          if (!c || c.templateCategory === "AUTHENTICATION") return; // never show OTP codes
          rows.forEach((r, i) => {
            const values = (c.rows[i]?.length ? c.rows[i] : c.variables || []).filter((v: any) => v != null && String(v).trim() !== "").map(String);
            found.set(r.sentWamid, values.length ? values : null);
          });
        }),
      );
      if (cache.size > 20000) cache.clear();
      for (const id of missing) cache.set(id, found.get(id) ?? null);
    } catch (e: any) {
      console.error("[sent variables]", e?.message);
    }
  }
  const out = new Map<string, string[]>();
  for (const id of ids) {
    const v = cache.get(id);
    if (v) out.set(id, v);
  }
  return out;
}
