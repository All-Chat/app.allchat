/* eslint-disable @typescript-eslint/no-explicit-any */
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";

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
async function getPayer(userId: string) {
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
 * Price of one template message to this recipient: the price of the recipient's country
 * (from the payer's country list), or the category price when no country matches.
 */
export function getPriceForRecipient(user: any, category: string, phone: unknown): number {
  const country = matchCountry(user, phone);
  if (country) {
    const cat = (category || "MARKETING").toUpperCase().trim();
    const key = cat === "UTILITY" ? "priceUtility" : cat === "AUTHENTICATION" ? "priceAuthentication" : "priceMarketing";
    const v = Number(country[key]);
    if (Number.isFinite(v) && v >= 0) return v;
  }
  return getPriceForCategory(user, category);
}

/**
 * Get the minimum price across all categories for a user.
 * Used to determine if the user can send at least one message.
 */
export function getMinPrice(user: any): number {
  const prices = [
    user.priceMarketing ?? 0.90,
    user.priceUtility ?? 0.50,
    user.priceAuthentication ?? 0.30,
  ].filter((p) => p > 0);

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
