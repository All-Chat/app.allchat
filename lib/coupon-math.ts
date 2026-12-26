/** What a coupon does. Safe for the browser, so the page and the server always count the same. */
import type { PlanId } from "@/lib/plan-features";

export const COUPON_PLANS: PlanId[] = ["basic", "growth", "pro"];
/** `every`: also on the auto-pay payments after the first one. `most`: the biggest discount in ₹, 0 = no limit. */
export type CouponRules = { code: string; percent: number; most: number; plans: PlanId[]; balance: boolean; every: boolean };

const round2 = (n: number) => Math.round(n * 100) / 100;
export const cleanCode = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20);

/** The rupees taken off a price before GST. At least ₹1 always stays to pay. */
export function discountOn(price: number, c: Pick<CouponRules, "percent" | "most"> | null | undefined): number {
  if (!c || !(price > 1)) return 0;
  const off = round2((price * c.percent) / 100);
  return round2(Math.max(0, Math.min(off, c.most > 0 ? c.most : off, price - 1)));
}
/** Changes when the admin changes what the coupon gives, so nobody pays another price than the one on the screen. */
export const couponTag = (c: CouponRules) => [c.code, c.percent, c.most, c.every ? 1 : 0].join(":");
