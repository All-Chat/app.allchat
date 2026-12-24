"use client";

/** Settings → Billing: add balance with Razorpay (lib/recharge.ts). */
import { useCallback, useEffect, useState } from "react";
import { Download, FileText, Loader2, Lock, PlusCircle } from "lucide-react";
import { toast } from "react-toastify";
import { useBrand } from "@/components/BrandProvider";
import { STATES } from "@/lib/gst";

type Buyer = { name: string; gstin: string; state: string; address: string };
type Bill = { orderId: string; billNo: string; amount: number; total: number; paidAt: string };
type Info = { access: "show" | "disable" | "hide"; min: number; max: number; gstPercent: number; buyer: Buyer; bills: Bill[]; more: boolean };
type Paid = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayWindow = { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void };

/** Buttons: the usual amounts, or bigger ones when the smallest allowed amount is higher */
const amountsFrom = (min: number) => (min <= 500 ? [500, 1000, 2000, 5000, 10000] : [min, min * 2, min * 3, min * 5, min * 10]);

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

async function openRazorpay(options: Record<string, unknown>): Promise<RazorpayWindow> {
  const w = window as unknown as { Razorpay?: new (o: Record<string, unknown>) => RazorpayWindow };
  if (!w.Razorpay)
    await new Promise<void>((done, bad) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => done();
      s.onerror = () => bad(new Error("The payment window could not be loaded. Check your internet and try again."));
      document.body.appendChild(s);
    });
  return new w.Razorpay!(options);
}

export default function AddBalanceCard({ onAdded }: { onAdded: () => void }) {
  const brand = useBrand();
  const [info, setInfo] = useState<Info | null>(null);
  const [amount, setAmount] = useState("500");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [buyer, setBuyer] = useState<Buyer>({ name: "", gstin: "", state: "", address: "" });
  const load = useCallback(async (first?: boolean) => {
    try {
      const d = await (await fetch("/api/recharge", { cache: "no-store" })).json();
      if (!d.success) return;
      setInfo(d);
      if (!first) return;
      setBuyer((b) => ({ ...b, ...d.buyer }));
      setAmount((a) => String(Math.max(Number(a) || 0, d.min)));
    } catch {
      /* the card just stays away */
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(true), 0);
    return () => clearTimeout(t);
  }, [load]);
  if (!info || (info.access === "hide" && !info.bills.length)) return null;
  const off = info.access === "disable";
  const n = Number(amount);
  const ok = n >= info.min && n <= info.max;
  const gst = Math.round(n * info.gstPercent) / 100;

  const showOlder = async () => {
    setLoadingOlder(true);
    try {
      const d = await (await fetch(`/api/recharge?older=${info.bills.length}`, { cache: "no-store" })).json();
      if (!d.success) throw new Error();
      setInfo((x) => x && { ...x, bills: [...x.bills, ...d.bills.filter((b: Bill) => !x.bills.some((y) => y.orderId === b.orderId))], more: d.more });
    } catch {
      toast.error("Could not load the older bills. Please try again.");
    } finally {
      setLoadingOlder(false);
    }
  };
  const finish = async (r: Paid) => {
    setBusy(true);
    try {
      const d = await (await fetch("/api/recharge", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) })).json();
      if (!d.success || !d.paid) throw new Error();
      toast.success(`${inr(n)} was added to your balance. You can download your bill below.`);
    } catch {
      // The money is safe: the server asks Razorpay again by itself
      setNote("Your payment is being checked. The balance is added by itself in a few minutes, so please don't pay again.");
    }
    setBusy(false);
    onAdded();
    load();
  };
  const pay = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const d = await (await fetch("/api/recharge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: n, buyer }) })).json();
      if (!d.success) throw new Error(d.message || "The payment could not be started.");
      const win = await openRazorpay({
        key: d.keyId, order_id: d.orderId, amount: d.paise, currency: "INR",
        name: brand.name, description: `Add ${inr(d.amount)} balance`,
        prefill: { name: d.name }, theme: { color: brand.primaryColor },
        handler: finish,
        modal: { ondismiss: () => setBusy(false) },
      });
      win.on("payment.failed", (r) => setError(r.error?.description || "The payment failed. You can try again."));
      win.open();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50";
  const set = (k: keyof Buyer) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBuyer((b) => ({ ...b, [k]: e.target.value }));
  const gstin = buyer.gstin.trim().toUpperCase();
  // The first two numbers of a GST number are the state
  const state = gstin.length === 15 ? gstin.slice(0, 2) : buyer.state;
  const filled = !!buyer.name.trim() && !!state;
  return (
    <>
    {info.access !== "hide" && (
    <div className="ac-card mt-4 p-5 sm:p-6">
      <p className="font-bold text-slate-900">Add balance</p>
      <p className="mt-0.5 text-xs text-slate-500">{off ? "Adding balance is turned off for your account. Please ask your admin." : "Pay by UPI, card or net banking. The balance is added at once."}</p>
      <fieldset disabled={off || busy} className={off ? "opacity-50" : ""}>
        <div className="mt-4 flex flex-wrap gap-2">
          {amountsFrom(info.min).filter((a) => a <= info.max).map((a) => (
            <button key={a} type="button" onClick={() => setAmount(String(a))} aria-pressed={n === a} className={`rounded-xl border px-4 py-2 text-sm font-bold ${n === a ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>{inr(a)}</button>
          ))}
        </div>
        <label className="mt-3 block text-xs font-semibold text-slate-600">
          Balance to add, in ₹
          <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))} className={`${box} !w-44 !text-lg !font-bold`} />
        </label>
        {!ok && amount !== "" && <p className="mt-2 text-xs text-amber-700">{n < info.min ? `The least you can add is ${inr(info.min)}.` : `The most you can add at once is ${inr(info.max)}.`}</p>}

        <p className="mt-5 text-sm font-bold text-slate-900">Who is the bill for?</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Name or company<input value={buyer.name} onChange={set("name")} maxLength={150} className={box} /></label>
          <label className="text-xs font-semibold text-slate-600">GST number (optional)<input value={buyer.gstin} onChange={set("gstin")} maxLength={15} placeholder="Only if you have one" className={`${box} uppercase placeholder:normal-case`} /></label>
          <label className="text-xs font-semibold text-slate-600">State
            <select value={state} onChange={set("state")} disabled={gstin.length === 15} className={box}>
              <option value="">Choose your state</option>
              {STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Address (optional)<input value={buyer.address} onChange={set("address")} maxLength={300} className={box} /></label>
        </div>

        {ok && (
          <dl className="mt-5 max-w-sm space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm">
            <div className="flex justify-between text-slate-600"><dt>Balance you get</dt><dd className="tabular-nums">{inr(n)}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>GST {info.gstPercent}%</dt><dd className="tabular-nums">+ {inr(gst)}</dd></div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-base font-bold text-slate-900"><dt>You pay</dt><dd className="tabular-nums">{inr(n + gst)}</dd></div>
          </dl>
        )}
        <button type="button" onClick={pay} disabled={!ok || !filled} className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">
          {busy ? <Loader2 size={16} className="animate-spin" /> : off ? <Lock size={16} /> : <PlusCircle size={16} />} {ok ? `Pay ${inr(n + gst)}` : "Add balance"}
        </button>
        {ok && !filled && !off && <p className="mt-2 text-xs text-slate-500">Fill in the name and state to pay.</p>}
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      {note && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">{note}</p>}
    </div>
    )}
    {info.bills.length > 0 && (
      <div className="ac-card mt-4 p-5 sm:p-6">
        <p className="font-bold text-slate-900">Your bills</p>
        <p className="mt-0.5 text-xs text-slate-500">The GST bill of every payment you made here.</p>
        <ul className="mt-3 divide-y divide-slate-100">
          {info.bills.map((b) => (
            <li key={b.orderId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
              <span className="min-w-0 flex-1 basis-40"><b className="block text-slate-900">{b.billNo}</b><span className="text-xs text-slate-500">{new Date(b.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></span>
              <b className="tabular-nums text-slate-900">{inr(b.total)}</b>
              <span className="flex gap-2">
                <a href={`/api/recharge/bill?order=${encodeURIComponent(b.orderId)}`} target="_blank" rel="noopener" className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><FileText size={14} /> Open</a>
                <a href={`/api/recharge/bill?download=1&order=${encodeURIComponent(b.orderId)}`} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"><Download size={14} /> Download</a>
              </span>
            </li>
          ))}
        </ul>
        {info.more && <button type="button" onClick={showOlder} disabled={loadingOlder} className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:underline disabled:opacity-50">{loadingOlder && <Loader2 size={14} className="animate-spin" />} Show older bills</button>}
      </div>
    )}
    </>
  );
}
