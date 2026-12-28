/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import CampaignReport from "@/models/CampaignReport";
import Template from "@/models/Template";

/** The cards of a campaign's carousel with their taps, or null when it was not a carousel. */
export async function readCardTaps(campaignId: string, userId: string, templateName: unknown) {
  const name = String(templateName || "").replace(/^["']|["']$/g, "").trim().toLowerCase();
  const [template, [taps]] = await Promise.all([
    Template.findOne({ userId, name, "components.type": "CAROUSEL" }).sort({ createdAt: -1 }).select("components").lean() as any,
    // Grouped per person first, so a person who taps twice is one person
    CampaignReport.aggregate([
      { $match: { campaignId: new mongoose.Types.ObjectId(campaignId), userId: new mongoose.Types.ObjectId(userId), "cardTaps.0": { $exists: true } } },
      { $unwind: "$cardTaps" },
      { $group: { _id: { person: "$_id", card: "$cardTaps.card", text: "$cardTaps.button", kind: "$cardTaps.kind" }, taps: { $sum: 1 } } },
      { $facet: {
        cards: [{ $group: { _id: { person: "$_id.person", card: "$_id.card" } } }, { $group: { _id: "$_id.card", people: { $sum: 1 } } }],
        buttons: [{ $group: { _id: { card: "$_id.card", text: "$_id.text", kind: "$_id.kind" }, people: { $sum: 1 }, taps: { $sum: "$taps" } } }, { $sort: { people: -1 } }],
      } },
    ]),
  ]);
  const part = (parts: any[] | undefined, type: string) => (parts || []).find((c) => c.type === type);
  const cards: any[] = part(template?.components, "CAROUSEL")?.cards || [];
  if (!cards.length && !taps.cards.length) return null;
  const count = Math.max(cards.length, ...taps.cards.map((r: any) => r._id));
  return Array.from({ length: count }, (_, i) => ({
    card: i + 1,
    text: String(part(cards[i]?.components, "BODY")?.text || ""),
    people: taps.cards.find((r: any) => r._id === i + 1)?.people || 0,
    buttons: taps.buttons.filter((r: any) => r._id.card === i + 1).map((r: any) => ({ text: r._id.text || "Button", kind: r._id.kind, people: r.people, taps: r.taps })),
  }));
}
