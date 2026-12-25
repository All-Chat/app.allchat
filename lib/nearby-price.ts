/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What one nearby search costs. Admin Panel → Prices has the price for everybody (0 = free), and an account can have
 * its own. A team member pays from the main account. Customers of a reseller never pay less than the reseller.
 */
import BillingProfile from "@/models/BillingProfile";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { formatINR, getPayer } from "@/lib/billing";
import { giveBack, payBatch } from "@/lib/prepaid";
import { Cache } from "@/lib/queue";

export const MAX_SEARCH_PRICE = 10_000;
/** null = nothing usable was typed */
export const cleanSearchPrice = (v: unknown): number | null => {
  const n = v === "" || v === null || v === undefined || typeof v === "boolean" ? NaN : Math.round(Number(v) * 100) / 100;
  return n >= 0 && n <= MAX_SEARCH_PRICE ? n : null;
};
const own = (u: any): number | null => (typeof u?.nearbySearchPrice === "number" ? u.nearbySearchPrice : null);

/** The price for everybody without an own price */
export async function searchPriceForAll(): Promise<number> {
  const p: any = await BillingProfile.findById("allchat").select("nearbySearchPrice").lean();
  return own(p) ?? 0;
}
export const priceFrom = (account: any, reseller: any, forAll: number): number => {
  if (!reseller) return own(account) ?? forAll;
  const floor = own(reseller) ?? forAll;
  return Math.max(own(account) ?? floor, floor);
};
export async function searchPrice(userId: string): Promise<{ price: number; payer: any }> {
  const payer: any = await getPayer(userId);
  if (!payer) return { price: 0, payer: null };
  const [reseller, forAll] = await Promise.all([payer.resellerId ? User.findById(payer.resellerId).select("nearbySearchPrice").lean() : null, searchPriceForAll()]);
  return { price: priceFrom(payer, reseller, forAll), payer };
}

/**
 * Takes the price first, then searches. The money comes back when the search fails or finds nobody.
 * Returns the text to show when the balance is too low.
 */
export async function paidSearch<T>(userId: string, words: string, search: () => Promise<{ data: T; empty: boolean }>): Promise<{ data: T; paid: number } | string> {
  const { price, payer } = await searchPrice(userId);
  if (!payer) return "Your account was not found.";
  if (!(await payBatch(payer._id, price))) return `One search costs ${formatINR(price)}, and your balance is ${formatINR(Number(payer.balance) || 0)}. Please add balance first.`;
  let done: { data: T; empty: boolean };
  try { done = await search(); } catch (e) { await giveBack(payer._id, price); throw e; }
  if (done.empty) await giveBack(payer._id, price);
  if (done.empty || !price) return { data: done.data, paid: 0 };
  // The money is taken and the answer is here: a problem with the list of payments must not lose it
  await Transaction.create({ userId: payer._id, type: "debit", amount: price, description: "Google Business Search", status: "success", createdAt: new Date(), metadata: { source: "nearby-search", query: words, by: String(userId) } }).catch((e) => console.error("[nearby] payment list:", e?.message));
  await Cache.deleteMany({ key: { $in: [`billing:${payer._id}`, `dashboard:${payer._id}`] } }).catch(() => {});
  return { data: done.data, paid: price };
}
