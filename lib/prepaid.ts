/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Strictly prepaid accounts (User.prepaid): everyone who signed up alone, and others the AllChat admin chooses.
 * A campaign only starts when the balance covers everybody who still waits for it, and every batch is paid before it
 * is sent, so also two campaigns at the same moment can't go below zero. Other accounts work as before.
 */
import CampaignReport from "@/models/CampaignReport";
import User from "@/models/User";
import { askWhom } from "@/lib/ask-whom";
import { chosenAccess } from "@/lib/recharge";
import { priceListReady } from "@/lib/price-list";
import { formatINR, getPriceForRecipient } from "@/lib/billing";

const cents = (n: number) => Math.round(n * 100) / 100;
export const costOf = (payer: any, category: string, phones: unknown[]) => cents(phones.reduce((s: number, p) => s + (Number(getPriceForRecipient(payer, category || "MARKETING", p)) || 0), 0));

/** "" when the campaign can go on, else how much is missing. */
export async function missingBalance(payer: any, campaign: { _id: unknown; templateCategory?: string; phoneNumbers?: unknown[] }): Promise<string> {
  if (!payer?.prepaid) return "";
  await priceListReady();
  // People who already got it are not paid again
  const finished = new Set((await CampaignReport.find({ campaignId: campaign._id, status: { $nin: ["pending", "queued"] } }).select("phone").lean<any[]>()).map((r) => String(r.phone)));
  const cost = costOf(payer, campaign.templateCategory || "MARKETING", (campaign.phoneNumbers || []).filter((p) => !finished.has(String(p))));
  const have = Number(payer.balance) || 0;
  return cost > have ? `This campaign costs ${formatINR(cost)} and your balance is ${formatINR(have)}. ${chosenAccess(payer) === "show" ? `Add ${formatINR(cents(cost - have))} in Settings → Billing` : `Ask ${askWhom(payer)} to add ${formatINR(cents(cost - have))}`}, then start it again.` : "";
}

/** Takes the price of a batch before it is sent. false = not enough balance, nothing was taken. */
export async function payBatch(payerId: unknown, cost: number): Promise<boolean> {
  if (cost <= 0) return true;
  return (await User.updateOne({ _id: payerId, balance: { $gte: cost } }, { $inc: { balance: -cost } })).modifiedCount > 0;
}
/** Gives back what was paid for messages that were not sent. */
export async function giveBack(payerId: unknown, amount: number) {
  if (cents(amount) > 0) await User.updateOne({ _id: payerId }, { $inc: { balance: cents(amount) } });
}
