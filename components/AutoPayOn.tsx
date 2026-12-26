"use client";

/** Settings → Plan, when auto-pay is off: turn it on again for the running plan. Nothing is paid now (lib/autopay.ts). */
import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useBrand } from "@/components/BrandProvider";
import CouponBox, { couponBody, type PageCoupon } from "@/components/CouponBox";
import { discountOn } from "@/lib/coupon-math";
import { type Buyer, buyerFilled, BuyerFields, inr, openRazorpay, type Paid } from "@/components/pay";
import { TermButtons } from "@/components/PlanBox";
import { TERM_NAME } from "@/lib/plan-features";

export type Resume = { planId: string; name: string; months: number; from: string; terms: { months: number; price: number; total: number }[] };
type Props = { resume: Resume; buyer: Buyer; gstPercent: number; freeLimit: number; call: (method: string, body?: unknown) => Promise<Record<string, unknown> & { paid?: boolean }>; reload: () => Promise<{ auto: unknown } | null>; onDone: (text: string) => void };
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

export default function AutoPayOn({ resume, buyer: known, gstPercent, freeLimit, call, reload, onDone }: Props) {
  const brand = useBrand();
  const [open, setOpen] = useState(false);
  const [months, setMonths] = useState(resume.months);
  const [buyer, setBuyer] = useState(known);
  // The saved details are enough; only asked when something is missing
  const [askBuyer] = useState(!buyerFilled(known));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [coupon, setCoupon] = useState<PageCoupon | null>(null);
  const price = resume.terms.find((t) => t.months === months)?.price || 0;
  const total = Math.round((price - discountOn(price, coupon)) * (100 + gstPercent)) / 100;

  const good = () => onDone(`Auto-pay is on again. ${inr(total)} is taken on ${day(resume.from)}.`);
  const finish = async (r: Paid) => {
    setBusy("check");
    let ok = false;
    try {
      // Banks often need some seconds to confirm
      for (let i = 0; i < 12 && !ok; i++) {
        if (i) await new Promise((next) => setTimeout(next, 5000));
        ok = !!(await call("PUT", r)).paid;
      }
    } catch (e) {
      setError((e as Error).message);
    }
    if (ok) good();
    else setError((x) => x || "Your bank has not answered yet. Auto-pay turns on by itself as soon as it does, so please look again in some minutes.");
    setBusy("");
    await reload();
  };
  const start = async () => {
    if (!buyerFilled(buyer)) return setError(buyer.name.trim() ? "Please choose your state for the bill first." : "Please enter the name for the bill first.");
    setBusy("open");
    setError("");
    try {
      const d = await call("POST", { resume: true, months, buyer, coupon: couponBody(coupon) });
      const win = await openRazorpay({
        key: d.keyId, subscription_id: d.subscriptionId, name: brand.name, description: `Auto-pay, ${resume.name}, ${TERM_NAME[months]}`,
        prefill: d.prefill, theme: { color: brand.primaryColor }, handler: finish,
        modal: {
          ondismiss: async () => {
            // Agreed in the UPI app and closed this window
            const now = await reload();
            setBusy("");
            if (now?.auto) good();
          },
        },
      });
      win.on("payment.failed", (r) => setError(r.error?.description || "It did not work. You can try again."));
      win.open();
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  };
  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <RefreshCw size={18} className="shrink-0" />
        <p className="min-w-0 flex-1 basis-60"><b>Auto-pay is off.</b> Your account stops after {day(resume.from)}, unless you renew or turn auto-pay on.</p>
        {!open && <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700">Turn on auto-pay</button>}
      </div>
      {open && (
        <fieldset disabled={!!busy} className="mt-4 rounded-xl bg-white p-4 text-slate-700">
          <p className="mb-3 font-semibold text-slate-900">{resume.name} plan, renew every:</p>
          <TermButtons lengths={resume.terms.map((t) => t.months)} months={months} onChange={setMonths} />
          {askBuyer && <div className="mb-4 -mt-3"><BuyerFields buyer={buyer} onChange={setBuyer} /></div>}
          <div className="mb-4 -mt-2"><CouponBox coupon={coupon} later onChange={setCoupon} check={async (code) => (await call("PATCH", { code, planId: resume.planId, later: true })).coupon as PageCoupon} /></div>
          <p className="max-w-xl">
            <b className="text-slate-900">You pay nothing for the plan today.</b> {inr(total)} with GST is taken on {day(resume.from)}, and then every {TERM_NAME[months].replace("1 ", "")}, until you turn it off. In the next window, scan the UPI code (on a computer, click <b>Show QR</b>) or add a card. Razorpay takes ₹5 to check your bank and sends it back by itself.
            {total > freeLimit && <> For this amount only a card works, and your bank asks you to <b className="text-slate-900">approve every payment</b>.</>}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={start} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">{busy && <Loader2 size={15} className="animate-spin" />} {busy === "check" ? "Checking with your bank…" : "Turn on auto-pay"}</button>
            <button type="button" onClick={() => { setOpen(false); setError(""); }} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Not now</button>
          </div>
          {error && <p role="alert" className="mt-3 font-medium text-red-600">{error}</p>}
        </fieldset>
      )}
    </div>
  );
}
