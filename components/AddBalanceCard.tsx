"use client";

/** Settings → Billing: add balance with Razorpay (lib/recharge.ts). */
import { useEffect, useState } from "react";
import { Loader2, Lock, PlusCircle } from "lucide-react";
import { toast } from "react-toastify";
import { useBrand } from "@/components/BrandProvider";

type Info = { access: "show" | "disable" | "hide"; min: number; max: number; gstPercent: number };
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
  useEffect(() => {
    fetch("/api/recharge", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      if (!d.success) return;
      setInfo(d);
      setAmount((a) => String(Math.max(Number(a) || 0, d.min)));
    }).catch(() => {});
  }, []);
  if (!info || info.access === "hide") return null;
  const off = info.access === "disable";
  const n = Number(amount);
  const ok = n >= info.min && n <= info.max;
  const gst = Math.round(n * info.gstPercent) / 100;

  const finish = async (r: Paid) => {
    setBusy(true);
    try {
      const d = await (await fetch("/api/recharge", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) })).json();
      if (!d.success || !d.paid) throw new Error();
      toast.success(`${inr(n)} was added to your balance`);
    } catch {
      // The money is safe: the server asks Razorpay again by itself
      setNote("Your payment is being checked. The balance is added by itself in a few minutes, so please don't pay again.");
    }
    setBusy(false);
    onAdded();
  };
  const pay = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const d = await (await fetch("/api/recharge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: n }) })).json();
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
  return (
    <div className="ac-card mt-4 p-5 sm:p-6">
      <p className="font-bold text-slate-900">Add balance</p>
      <p className="mt-0.5 text-xs text-slate-500">{off ? "Adding balance is turned off for your account. Please ask your admin." : "Pay by UPI, card or net banking. The balance is added at once."}</p>
      <fieldset disabled={off || busy} className={off ? "opacity-50" : ""}>
        <div className="mt-4 flex flex-wrap gap-2">
          {amountsFrom(info.min).filter((a) => a <= info.max).map((a) => (
            <button key={a} type="button" onClick={() => setAmount(String(a))} aria-pressed={n === a} className={`rounded-xl border px-4 py-2 text-sm font-bold ${n === a ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>{inr(a)}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-600">
            Amount in ₹
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))} className="mt-1.5 block w-40 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-lg font-bold text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20" />
          </label>
          <button type="button" onClick={pay} disabled={!ok} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">
            {busy ? <Loader2 size={16} className="animate-spin" /> : off ? <Lock size={16} /> : <PlusCircle size={16} />} {ok ? `Pay ${inr(n + gst)}` : "Add balance"}
          </button>
        </div>
        {ok && gst > 0 && <p className="mt-2 text-xs text-slate-500">{inr(n)} balance + {inr(gst)} GST ({info.gstPercent}%)</p>}
        {!ok && amount !== "" && <p className="mt-2 text-xs text-amber-700">{n < info.min ? `The least you can add is ${inr(info.min)}.` : `The most you can add at once is ${inr(info.max)}.`}</p>}
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      {note && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">{note}</p>}
    </div>
  );
}
