/* eslint-disable @typescript-eslint/no-explicit-any */
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { COUNTRIES, type Country, countryOf, type Price } from "@/lib/meta-rates";
import { listPrice, priceListReady } from "@/lib/price-list";

/**
 * Valid WhatsApp template categories
 */
export const TEMPLATE_CATEGORIES = ["MARKETING", "UTILITY", "AUTHENTICATION"] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

/**
 * Helper: Get the user who actually pays for the messages.
 * If the user is a sub-user (has parentTenantId), return the Parent Tenant.
 * Otherwise, return the user themselves.
 */
export async function getPayer(userId: string) {
  await connectDB();
  const user = await User.findById(userId);
  if (!user) return null;

  if (user.parentTenantId) {
    const parent = await User.findOne({ tenantId: user.parentTenantId });
    return parent || user; // Fallback to user if parent not found (safety)
  }
  
  return user;
}

/**
 * Get the price for a specific template category for a user.
 * Falls back to legacy pricePerMessage if category-specific price is not set.
 */
export function getPriceForCategory(user: any, category: string): number {
  const cat = (category || "MARKETING").toUpperCase().trim();
  if (user.usesPriceList) return getPriceForRecipient(user, category, "919999999999");

  switch (cat) {
    case "MARKETING":
      return user.priceMarketing ?? user.pricePerMessage ?? 0.90;
    case "UTILITY":
      return user.priceUtility ?? user.pricePerMessage ?? 0.50;
    case "AUTHENTICATION":
      return user.priceAuthentication ?? user.pricePerMessage ?? 0.30;
    default:
      // Unknown category — use marketing price as default
      return user.priceMarketing ?? user.pricePerMessage ?? 0.90;
  }
}

/** The enabled country whose code matches the start of the phone number (longest code wins). */
export function matchCountry(user: any, phone: unknown): any | null {
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return null;
  const list: any[] = Array.isArray(user?.enabledCountries) ? user.enabledCountries : [];
  let best: any = null;
  for (const c of list) {
    const code = String(c?.code ?? "").replace(/\D/g, "");
    if (code && digits.startsWith(code) && (!best || code.length > String(best.code).replace(/\D/g, "").length)) best = c;
  }
  return best;
}

/**
 * Price of one template message to this recipient: first the special price of this account for the country, then the
 * price list of all countries (Admin Panel → Prices). Accounts from before the list keep their own price for India.
 */
const INDIA = COUNTRIES.find((c) => c.iso === "IN") as Country;
const priceIn = (p: Price, category: string) => {
  const cat = (category || "MARKETING").toUpperCase().trim();
  return cat === "UTILITY" ? p.utility : cat === "AUTHENTICATION" ? p.authentication : p.marketing;
};

export type CountryPrice = { name: string; code: string; priceMarketing: number; priceUtility: number; priceAuthentication: number; special?: boolean };
/** Every country this account can message, with what it pays: its special prices first, then India, then the rest. */
export async function countriesFor(payer: any): Promise<CountryPrice[]> {
  await priceListReady();
  const special: CountryPrice[] = (payer?.enabledCountries || []).map((c: any) => ({ name: c.name || `+${c.code}`, code: String(c.code || "").replace(/\D/g, ""), priceMarketing: Number(c.priceMarketing) || 0, priceUtility: Number(c.priceUtility) || 0, priceAuthentication: Number(c.priceAuthentication) || 0, special: true }));
  if (Number(payer?.maxEnabledCountries) > 0 && special.length) return special;
  const have = new Set(special.map((c) => c.code));
  // Kazakhstan is dialled like Russia (+7); its own price is found by the number itself
  const rest = COUNTRIES.filter((c) => c.iso !== "KZ" && !have.has(c.codes[0])).map((c) => {
    const at = (category: string) => getPriceForRecipient(payer || {}, category, c.codes[0].padEnd(11, "0"));
    return { name: c.iso === "RU" ? "Russia, Kazakhstan" : c.name, code: c.codes[0], priceMarketing: at("MARKETING"), priceUtility: at("UTILITY"), priceAuthentication: at("AUTHENTICATION") };
  });
  return [...special, ...rest.filter((c) => c.code === "91"), ...rest.filter((c) => c.code !== "91")];
}
/** false = this account may only message its own countries, and this is another one */
export const mayMessage = (payer: any, phone: unknown) => !(Number(payer?.maxEnabledCountries) > 0 && payer.enabledCountries?.length) || !!matchCountry(payer, phone);

export function getPriceForRecipient(user: any, category: string, phone: unknown): number {
  const country = matchCountry(user, phone);
  if (country) {
    const cat = (category || "MARKETING").toUpperCase().trim();
    const key = cat === "UTILITY" ? "priceUtility" : cat === "AUTHENTICATION" ? "priceAuthentication" : "priceMarketing";
    const v = Number(country[key]);
    if (Number.isFinite(v) && v >= 0) {
      // A reseller's price for +1 (USA) must not make Jamaica (+1 876) cheaper than the price list
      const real = user?.resellerId ? countryOf(phone) : null;
      const named = real && countryOf(String(country.code).replace(/\D/g, "").padEnd(11, "0"));
      return real && named && real.iso !== named.iso ? Math.max(v, priceIn(listPrice(real), category)) : v;
    }
  }
  const c = countryOf(phone);
  if (c && (c.iso !== "IN" || user?.usesPriceList)) return priceIn(listPrice(c), category);
  return user?.usesPriceList ? priceIn(listPrice(INDIA), category) : getPriceForCategory(user, category);
}

/**
 * Get the minimum price across all categories for a user.
 * Used to determine if the user can send at least one message.
 */
export function getMinPrice(user: any): number {
  const own = [
    user.priceMarketing ?? 0.90,
    user.priceUtility ?? 0.50,
    user.priceAuthentication ?? 0.30,
    // A country can be cheaper than the price for the rest of the world
    ...(Array.isArray(user.enabledCountries) ? user.enabledCountries : []).flatMap((c: any) => [Number(c?.priceMarketing), Number(c?.priceUtility), Number(c?.priceAuthentication)]),
  ];
  const prices = (user.usesPriceList ? [...own.slice(3), ...(["marketing", "utility", "authentication"] as const).map((k) => listPrice(INDIA)[k])] : own).filter((p) => p > 0);

  if (prices.length === 0) return 0; // All free
  return Math.min(...prices);
}

/**
 * Check if user (or their parent tenant) has sufficient balance for a given cost.
 * If the determined price is 0, messages are free — always returns true.
 */
export async function hasSufficientBalance(
  userId: string,
  requiredAmount: number
): Promise<{ sufficient: boolean; balance: number; pricePerMessage: number }> {
  const payer = await getPayer(userId);
  if (!payer) return { sufficient: false, balance: 0, pricePerMessage: 0 };

  const balance = payer.balance || 0;
  const pricePerMessage = requiredAmount || 0;

  if (pricePerMessage === 0) return { sufficient: true, balance, pricePerMessage };

  return {
    sufficient: balance >= requiredAmount,
    balance,
    pricePerMessage,
  };
}

/**
 * Check if user (or their parent tenant) has sufficient balance for a specific category.
 */
export async function hasSufficientBalanceForCategory(
  userId: string,
  category: string,
  phone?: unknown
): Promise<{ sufficient: boolean; balance: number; price: number; category: string }> {
  await priceListReady();
  const payer = await getPayer(userId);
  if (!payer) return { sufficient: false, balance: 0, price: 0, category };

  const balance = payer.balance || 0;
  const price = phone !== undefined ? getPriceForRecipient(payer, category, phone) : getPriceForCategory(payer, category);

  if (price === 0) return { sufficient: true, balance, price, category };

  return { sufficient: balance >= price, balance, price, category };
}

/**
 * Deduct balance from user (or their parent tenant) after a successful message send.
 * Uses Math.round to avoid floating-point precision issues.
 */
export async function deductBalance(
  userId: string,
  amount: number
): Promise<{ success: boolean; newBalance: number }> {
  const payer = await getPayer(userId);
  if (!payer) return { success: false, newBalance: 0 };

  return { success: true, newBalance: await takeBalance(payer._id, amount) };
}

/**
 * Takes money from a wallet inside the database (never below 0) and returns what is left. A balance read earlier must
 * never be written back: a recharge made in between would be lost.
 */
export async function takeBalance(payerId: unknown, amount: number): Promise<number> {
  const after: any = await User.findOneAndUpdate(
    { _id: payerId },
    [{ $set: { balance: { $round: [{ $max: [0, { $subtract: [{ $ifNull: ["$balance", 0] }, amount] }] }, 2] } } }],
    { returnDocument: "after", updatePipeline: true },
  )
    .select("balance")
    .lean();
  return after?.balance || 0;
}

/**
 * Format a number as Indian Rupee currency string.
 */
export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
