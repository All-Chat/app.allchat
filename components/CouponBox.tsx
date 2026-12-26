"use client";

/** "Have a coupon?" wherever AllChat is paid: balance, plans, auto-pay and the signup (lib/coupons.ts). */
import { useState } from "react";
import { Loader2, TicketPercent, X } from "lucide-react";
import { inr, payBox } from "@/components/pay";
import { cleanCode, type CouponRules } from "@/lib/coupon-math";

export type PageCoupon = CouponRules & { tag: string };
/** What goes to the server with the payment */
export const couponBody = (c: PageCoupon | null) => (c ? { code: c.code, tag: c.tag } : undefined);

/**
 * `check` asks the server and throws the reason when the code does not work. `why`: the coupon is good, but not for what
 * is chosen now. `later`: auto-pay follows, so tell if the discount stays.
 */
export default function CouponBox({ coupon, why = "", later = false, check, onChange }: { coupon: PageCoupon | null; why?: string; later?: boolean; check: (code: string) => Promise<PageCoupon>; onChange: (c: PageCoupon | null) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const apply = async () => {
    if (!code || busy) return;
    setBusy(true);
    setError("");
    try {
      onChange(await check(code));
      setCode("");
    } catch (e) {
      setError(e instanceof TypeError ? "No connection. Please try again." : (e as Error).message);
    }
    setBusy(false);
  };
  if (coupon)
    return (
      <div role="status" className={`mt-5 flex max-w-md items-start gap-3 rounded-xl border p-3.5 text-sm ${why ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
        <TicketPercent size={18} className="mt-0.5 shrink-0" />
        <p className="min-w-0 flex-1"><b>{coupon.code}</b> {why || <>gives you {coupon.percent}% off{coupon.most ? `, up to ${inr(coupon.most)}` : ""}{later ? (coupon.every ? ", on every payment" : ", on your first payment") : ""}.</>}</p>
        <button type="button" onClick={() => { onChange(null); setError(""); }} aria-label={`Remove the coupon ${coupon.code}`} className="rounded-lg p-1 hover:bg-black/5"><X size={16} /></button>
      </div>
    );
  return (
    <div className="mt-5 max-w-md">
      <label className="block text-xs font-semibold text-slate-600" htmlFor="coupon-code">Coupon code (optional)</label>
      <div className="flex items-stretch gap-2">
        <input id="coupon-code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Enter your code" onChange={(e) => { setCode(cleanCode(e.target.value)); setError(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }} aria-invalid={!!error} aria-describedby={error ? "coupon-error" : undefined} className={`${payBox} min-w-0 flex-1 uppercase placeholder:normal-case`} />
        <button type="button" onClick={apply} disabled={!code || busy} className="mt-1.5 flex shrink-0 items-center gap-2 rounded-xl border border-emerald-600 bg-white px-5 text-sm font-bold text-emerald-700 hover:bg-emerald-50 disabled:border-slate-200 disabled:text-slate-400">{busy && <Loader2 size={15} className="animate-spin" />} Apply</button>
      </div>
      {error && <p id="coupon-error" role="alert" className="mt-1.5 text-sm font-medium text-red-600">{error}</p>}
    </div>
  );
}
