/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What a reseller's customers pay per message: the reseller may ask more than AllChat's price, never less.
 * AllChat's price can go up later (price list, Meta, or the reseller's own prices); customers who are then too cheap are
 * raised to it (liftCustomerPrices). Nothing is ever lowered.
 */
import { type CountryPrice, countriesFor, getPriceForCategory, getPriceForRecipient } from "@/lib/billing";
import { priceListReady } from "@/lib/price-list";
import User from "@/models/User";

const KEYS = [["priceMarketing", "MARKETING", "marketing"], ["priceUtility", "UTILITY", "utility"], ["priceAuthentication", "AUTHENTICATION", "login code"]] as const;
const round2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
const digits = (code: unknown) => String(code ?? "").replace(/\D/g, "");

/** What AllChat asks this reseller, for every country it may use: the lowest prices for its customers. */
export async function lowestPrices(reseller: any): Promise<Map<string, CountryPrice>> {
  return new Map((await countriesFor(reseller)).map((c) => [c.code, c]));
}
const indiaOf = (reseller: any, lowest: Map<string, CountryPrice>): any =>
  lowest.get("91") || Object.fromEntries(KEYS.map(([key, category]) => [key, getPriceForCategory(reseller, category)]));

/** "" when the reseller may ask these prices, else what is wrong. */
export async function priceProblem(body: any, reseller: any): Promise<string> {
  const lowest = await lowestPrices(reseller);
  const india = indiaOf(reseller, lowest);
  const plain: [string, number, string][] = [...KEYS.map(([key, , label]): [string, number, string] => [key, india[key], label]), ["pricePerMessage", india.priceMarketing, "message"]];
  for (const [key, floor, label] of plain)
    if (body[key] !== undefined && body[key] !== null && !(round2(body[key]) >= round2(floor))) return `The ${label} price can't be lower than your price of ₹${round2(floor).toFixed(2)}.`;
  if (!Array.isArray(body.enabledCountries)) return "";
  const seen = new Set<string>();
  for (const c of body.enabledCountries) {
    const code = digits(c?.code), floor = lowest.get(code);
    if (!code) return "Choose a country for every price.";
    if (!floor) return `+${code} is not a country you can use.`;
    if (seen.has(code)) return `${floor.name} is there twice.`;
    seen.add(code);
    for (const [key, , label] of KEYS)
      if (round2(c[key]) < round2(floor[key])) return `${floor.name}: the ${label} price can't be lower than your price of ₹${round2(floor[key]).toFixed(2)}.`;
  }
  return "";
}

/** What has to be raised for this customer, or null. */
export function liftOf(customer: any, reseller: any, lowest: Map<string, CountryPrice>): Record<string, any> | null {
  const set: Record<string, any> = {};
  const india = indiaOf(reseller, lowest);
  // The plain prices count for India, unless the account follows the price list
  if (!customer.usesPriceList) for (const [key, category] of KEYS) if (round2(getPriceForCategory(customer, category)) < round2(india[key])) set[key] = round2(india[key]);

  let changed = false;
  const own: any[] = (customer.enabledCountries || []).map((c: any) => {
    const floor = lowest.get(digits(c.code));
    const out: any = { name: c.name, code: c.code, priceMarketing: c.priceMarketing, priceUtility: c.priceUtility, priceAuthentication: c.priceAuthentication };
    if (floor) for (const [key] of KEYS) if (round2(c[key]) < round2(floor[key])) (out[key] = round2(floor[key])), (changed = true);
    return out;
  });
  // A country with a special price for the reseller; not when the list says which countries the customer may use
  if (!(Number(customer.maxEnabledCountries) > 0 && own.length)) {
    const now = { ...customer, ...set, enabledCountries: own };
    for (const floor of lowest.values()) {
      if (!floor.special || own.some((c) => digits(c.code) === floor.code)) continue;
      const pays = KEYS.map(([key, category]) => [key, round2(getPriceForRecipient(now, category, floor.code.padEnd(11, "0")))] as const);
      if (pays.every(([key, p]) => p >= round2(floor[key]))) continue;
      own.push({ name: floor.name, code: floor.code, ...Object.fromEntries(pays.map(([key, p]) => [key, Math.max(p, round2(floor[key]))])) });
      changed = true;
    }
  }
  if (changed) set.enabledCountries = own;
  return Object.keys(set).length ? set : null;
}

/** For one reseller, or all of them. Returns how many customers were raised. */
export async function liftCustomerPrices(resellerId?: string): Promise<number> {
  const FIELDS = "resellerId usesPriceList enabledCountries maxEnabledCountries priceMarketing priceUtility priceAuthentication pricePerMessage";
  const customers: any[] = await User.find({ resellerId: resellerId || { $gt: "" }, parentTenantId: { $in: [null, ""] } }).select(FIELDS).lean();
  if (!customers.length) return 0;
  await priceListReady(true);
  const resellers: any[] = await User.find({ _id: { $in: [...new Set(customers.map((c) => String(c.resellerId)))] }, isReseller: true }).select(FIELDS).lean();
  let n = 0;
  for (const r of resellers) {
    const lowest = await lowestPrices(r);
    for (const c of customers.filter((x) => String(x.resellerId) === String(r._id))) {
      const set = liftOf(c, r, lowest);
      if (set) n += (await User.updateOne({ _id: c._id }, { $set: set })).modifiedCount;
    }
  }
  return n;
}
