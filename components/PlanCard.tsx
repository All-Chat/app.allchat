"use client";

/**
 * The plan of the account: buying, renewing, and auto-pay (lib/plans.ts, lib/autopay.ts). In Settings → Plan, on the
 * login page after a plan ended, and as the last step of the signup.
 */
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Loader2, RefreshCw } from "lucide-react";
import { useBrand } from "@/components/BrandProvider";
import AutoPayOn, { type Resume } from "@/components/AutoPayOn";
import PlanBox, { boxGrid, TermButtons } from "@/components/PlanBox";
import { TERM_NAME } from "@/lib/plan-features";
import CouponBox, { couponBody, type PageCoupon } from "@/components/CouponBox";
import { discountOn } from "@/lib/coupon-math";
import { type Buyer, buyerFilled, BuyerFields, inr, NO_BUYER, openRazorpay, type Paid } from "@/components/pay";

type Term = { months: number; price: number; credit: number; pay: number; until: string; extraDays: number; startsNow: boolean };
type Offer = { id: string; name: string; line: string; points: string[]; badge: string; price: number; action: "buy" | "renew" | "upgrade" | "trial" | "no"; why: string; terms: Term[] };
type Auto = { plan: string; months: number; total: number; nextAt: string; problem: boolean; asks: boolean };
type Info = {
  access: "show" | "disable" | "hide"; current: { id: string; name: string; expiry: string | null; active: boolean } | null; plans: Offer[]; gstPercent: number; buyer: Buyer;
  ask: string; autoPay: boolean; freeLimit: number; trialDays: number; trialWaiting: boolean; auto: Auto | null; resume?: Resume | null;
};

const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
const WORD = { buy: "Choose", renew: "Renew", upgrade: "Move to", trial: "Start with", no: "" };

/** `pass`: the one-hour pass from the login or signup page. `only`: the plan that was already chosen on the signup page. */
export default function PlanCard({ pass = "", only, onPaid }: { pass?: string; only?: { plan: string; months: number }; onPaid?: () => void }) {
  const brand = useBrand();
  const [info, setInfo] = useState<Info | null>(null);
  const [failed, setFailed] = useState("");
  const [open, setOpen] = useState(!!pass);
  const [pick, setPick] = useState(only?.plan || "");
  const [wanted, setWanted] = useState(only?.months || 12);
  const [buyer, setBuyer] = useState<Buyer>(NO_BUYER);
  const [coupon, setCoupon] = useState<PageCoupon | null>(null);
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState("");

  const call = useCallback(async (method: string, body?: unknown) => {
    const r = await fetch("/api/plans", { method, cache: "no-store", headers: { "Content-Type": "application/json", ...(pass ? { "x-renew-pass": pass } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "Something went wrong. Please try again.");
    return d;
  }, [pass]);
  const load = useCallback(async (first?: boolean) => {
    try {
      const d = (await call("GET")) as Info;
      setInfo(d);
      if (first) setBuyer((b) => ({ ...b, ...d.buyer }));
      // Ends soon without auto-pay: show the plans at once
      if (first && !d.auto && d.current?.expiry && daysLeft(d.current.expiry) <= 30) setOpen(true);
      return d;
    } catch (e) {
      setFailed((e as Error).message);
      return null;
    }
  }, [call]);
  useEffect(() => {
    const t = setTimeout(() => load(true), 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!info) return pass ? <p className="p-6 text-center text-sm text-slate-600">{failed || "Loading the plans…"}</p> : null;
  const now = info.current;
  if (!now) return pass ? <p className="p-6 text-center text-sm text-slate-600">Please ask the owner of your account.</p> : <div className="ac-card p-5 text-sm text-slate-600 sm:p-6">Your main account pays for the plan. Please ask its owner about it.</div>;
  const off = info.access === "disable";
  const p = info.plans.find((x) => x.id === pick && x.action !== "no");
  const lengths = info.plans[0]?.terms.map((x) => x.months) || [];
  const months = lengths.includes(wanted) ? wanted : lengths[lengths.length - 1] || 12;
  const t = p?.terms.find((x) => x.months === months);
  const withGst = (n: number) => Math.round(n * (100 + info.gstPercent)) / 100;
  const trial = p?.action === "trial";
  // A coupon stays when another plan is chosen, but only counts where it fits
  const couponWhy = !coupon || !p ? "" : !(coupon.plans as string[]).includes(p.id) ? `does not work for the ${p.name} plan.` : trial && !coupon.every ? "works when you pay for a plan, not for a plan that starts later." : "";
  const used = couponWhy ? null : coupon;
  const offToday = t && !trial ? discountOn(t.pay, used) : 0, offLater = t && used?.every ? discountOn(t.price, used) : 0;
  const total = t ? withGst(t.pay - offToday) : 0, later = t ? withGst(t.price - offLater) : 0;
  // UPI auto-pay looks at today's amount and the regular one together, unless they are the same payment
  const big = (trial || (t?.startsNow && offToday === offLater) ? later : later + total) > info.freeLimit;
  const useAuto = info.autoPay && (trial || !big || auto);
  const left = now.expiry ? daysLeft(now.expiry) : null;
  const sellable = info.access !== "hide" && info.plans.length > 0;

  const finish = async (r: Paid & { razorpay_subscription_id?: string }) => {
    setBusy(true);
    setChecking(true);
    let ok = false;
    try {
      // Banks often need some seconds to confirm: ask for about a minute
      for (let i = 0; i < 12 && !ok; i++) {
        if (i) await new Promise((next) => setTimeout(next, 5000));
        ok = !!(await call("PUT", r)).paid;
      }
      if (!ok) throw new Error();
      setDone(trial ? `Your free trial is on until ${day(inDays(info.trialDays))}.` : `Thank you! Your ${p?.name} plan is active until ${t ? day(t.until) : ""}. ${pass ? "Your dashboard opens now." : "Your bill is in Billing."}`);
      setCoupon(null);
      setPick("");
    } catch {
      // The money is safe: the server asks Razorpay again by itself
      setNote("Your payment is being checked. Everything starts by itself in a few minutes, so please don't pay again.");
    }
    setChecking(false);
    setBusy(false);
    await load();
    // The signup and login pages go on to the account, so there it has to be sure
    if (ok || !pass) onPaid?.();
  };
  const pay = async () => {
    if (!p || !t) return;
    if (!buyerFilled(buyer)) return setError(buyer.name.trim() ? "Please choose your state for the bill first." : "Please enter the name for the bill first.");
    setBusy(true);
    setError("");
    setNote("");
    setDone("");
    try {
      const d = await call("POST", { planId: p.id, months, buyer, pay: t.pay, auto: useAuto, coupon: couponBody(used) });
      const win = await openRazorpay({
        key: d.keyId, ...(d.subscriptionId ? { subscription_id: d.subscriptionId } : { order_id: d.orderId, amount: d.paise, currency: "INR" }),
        name: brand.name, description: `${p.name} plan, ${TERM_NAME[months]}`,
        prefill: d.prefill, theme: { color: brand.primaryColor },
        handler: finish,
        modal: {
          ondismiss: async () => {
            // Paid in the UPI app and closed this window: look before saying nothing happened
            const now = trial || pass ? await load() : null;
            setBusy(false);
            if (now && !now.trialWaiting && now.current?.active) {
              setDone(`Your ${trial ? "free trial" : "plan"} is on until ${now.current.expiry ? day(now.current.expiry) : ""}.`);
              setPick("");
              onPaid?.();
            }
          },
        },
      });
      win.on("payment.failed", (r) => setError(r.error?.description || "The payment failed. You can try again."));
      win.open();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const stop = async () => {
    if (!window.confirm(`Turn auto-pay off? Your plan stays until ${now.expiry ? day(now.expiry) : "its end"}. After that you have to pay yourself, or your account stops.`)) return;
    setBusy(true);
    setError("");
    try {
      await call("DELETE");
      setDone("Auto-pay is off. Nothing more is taken from your bank. You can turn it on again below.");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
    load();
  };

  return (
    <div className={pass ? "" : "ac-card p-5 sm:p-6"}>
      {!pass && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${!info.auto && left !== null && left <= 15 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}><CalendarClock size={20} /></span>
              <div>
                <p className="text-sm font-semibold text-slate-500">Your plan</p>
                <p className="text-lg font-bold text-slate-900">{now.name || "Active"}</p>
                <p className={`text-sm ${!info.auto && left !== null && left <= 15 ? "font-semibold text-red-600" : "text-slate-600"}`}>
                  {!now.expiry ? "No end date" : left !== null && left <= 0 ? `Ended on ${day(now.expiry)}` : `Until ${day(now.expiry)}${left !== null && left <= 60 ? ` (${left} ${left === 1 ? "day" : "days"} left)` : ""}`}
                </p>
              </div>
            </div>
            {sellable && <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">{open ? "Hide plans" : "Renew or change plan"}</button>}
          </div>
          {info.auto && (
            <div className={`mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-4 text-sm ${info.auto.problem ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"}`}>
              <RefreshCw size={18} className="shrink-0" />
              <p className="min-w-0 flex-1 basis-60">
                {info.auto.problem ? <><b>Your bank did not pay.</b> Please renew below, so your account does not stop.</> : <><b>Auto-pay is on.</b> {inr(info.auto.total)} for {info.auto.plan}, {TERM_NAME[info.auto.months]}, is taken on {day(info.auto.nextAt)}.{info.auto.asks ? " Your bank asks you to approve it, so please look at its message then." : ""}</>}
              </p>
              <button type="button" disabled={busy} onClick={stop} className="rounded-lg border border-current/30 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Turn off auto-pay</button>
            </div>
          )}
          {!info.auto && info.resume && <AutoPayOn key={`${info.resume.planId}${info.resume.from}`} resume={info.resume} buyer={info.buyer} gstPercent={info.gstPercent} freeLimit={info.freeLimit} call={call} reload={load} onDone={(text) => { setDone(text); setNote(""); onPaid?.(); }} />}
        </>
      )}
      {!sellable && !pass && (now.expiry || info.ask !== "your admin") && <p className="mt-3 text-sm text-slate-600">To renew or change it, please ask {info.ask}.</p>}
      {!sellable && pass && <p className="p-6 text-center text-sm text-slate-600">Please ask {info.ask} to renew your plan.</p>}
      {done && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{done}</p>}
      {checking && <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-800"><Loader2 size={16} className="animate-spin" /> We are checking your payment with the bank. Please keep this page open.</p>}
      {note && <p role="status" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{note}</p>}

      {open && sellable && (
        <fieldset disabled={busy} className={pass ? "" : "mt-5"}>
          {off && <p className="mb-3 text-sm text-slate-600">Buying a plan is turned off for your account. Please ask your admin.</p>}
          {!only && (
            <>
              <TermButtons lengths={lengths} months={months} onChange={setWanted} />
              <div className={boxGrid}>
                {info.plans.map((x) => <PlanBox key={x.id} p={x} price={x.terms.find((y) => y.months === months)?.price ?? x.price} months={months} current={x.id === now.id} chosen={x.id === pick} why={x.why} locked={off} button={x.action === "no" ? "" : `${WORD[x.action]} ${x.name}`} onChoose={() => { setPick(x.id); setError(""); }} />)}
              </div>
            </>
          )}
          {p && t && !off && (
            <div className={only ? "" : "mt-6 border-t border-slate-100 pt-1"}>
              <BuyerFields buyer={buyer} onChange={setBuyer} />
              <CouponBox coupon={coupon} why={couponWhy} later={useAuto} onChange={setCoupon} check={async (code) => (await call("PATCH", { code, planId: p.id, later: trial })).coupon} />
              <dl className="mt-5 max-w-md space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                <div className="flex justify-between gap-3"><dt>{p.name} plan, {TERM_NAME[months]}</dt><dd className="tabular-nums">{inr(t.price)}</dd></div>
                {t.credit > 0 && <div className="flex justify-between gap-3 text-emerald-700"><dt>Unused days of your {now.name} plan</dt><dd className="tabular-nums">- {inr(t.credit)}</dd></div>}
                {used && <div className="flex justify-between gap-3 text-emerald-700"><dt>Coupon {used.code}</dt><dd className="tabular-nums">- {inr(trial ? offLater : offToday)}</dd></div>}
                <div className="flex justify-between gap-3"><dt>GST {info.gstPercent}%</dt><dd className="tabular-nums">+ {inr(Math.round((trial ? later - (t.price - offLater) : total - (t.pay - offToday)) * 100) / 100)}</dd></div>
                {trial ? (
                  <>
                    <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 text-base font-bold text-slate-900"><dt>You pay today</dt><dd className="tabular-nums">{inr(0)}</dd></div>
                    <div className="flex justify-between gap-3 text-base font-bold text-slate-900"><dt>On {day(inDays(info.trialDays))}</dt><dd className="tabular-nums">{inr(later)}</dd></div>
                  </>
                ) : (
                  <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 text-base font-bold text-slate-900"><dt>You pay</dt><dd className="tabular-nums">{inr(total)}</dd></div>
                )}
                {!trial && <p className="pt-1 text-xs">Active until {day(t.until)}.{t.extraDays > 0 ? ` This includes ${t.extraDays} extra days, because your unused days are worth more than the price.` : ""}{p.action === "upgrade" ? ` Your new plan starts today.${t.credit ? "" : " The days left of your old plan were not paid online, so they are not taken off the price. Ask your admin if this is wrong."}` : ""}</p>}
              </dl>
              {info.autoPay && !trial && big && (
                <label className="mt-4 flex max-w-xl items-start gap-2.5 text-sm text-slate-700"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" /> <span><b>Renew by itself.</b> Only with a card, because UPI auto-pay does not work for this amount. Without it you can pay now with UPI, card or net banking, and renew yourself later.</span></label>
              )}
              {useAuto && (
                <p className="mt-4 max-w-xl text-sm text-slate-600">
                  {trial ? <>To start, scan the UPI code or add a card in the next window. On a computer, click <b className="text-slate-900">Show QR</b> there. Razorpay takes ₹5 to check your bank and sends it back by itself. </> : null}
                  <b className="text-slate-900">Auto-pay:</b> {inr(later)} is taken {trial ? `on ${day(inDays(info.trialDays))}` : `on ${day(t.until)}`}, and then every {TERM_NAME[months].replace("1 ", "")}, until you turn it off. You can do that any time in Settings → Plan{trial ? ", also before the first payment" : ""}.
                  {big && <> For this amount only a card works{later > info.freeLimit ? ", and" : "."}</>}{later > info.freeLimit && <> your bank asks you to <b className="text-slate-900">approve every payment</b>.</>}
                </p>
              )}
              <button type="button" onClick={pay} className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">
                {busy && <Loader2 size={16} className="animate-spin" />} {trial ? `Turn on auto-pay and start ${info.trialDays} free days` : `Pay ${inr(total)}`}
              </button>
            </div>
          )}
        </fieldset>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
    </div>
  );
}
