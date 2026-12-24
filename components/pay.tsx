"use client";

/** Shared by "Add balance" and "Your plan": the Razorpay window and who the bill is for. */
import { STATES } from "@/lib/gst";

export type Buyer = { name: string; gstin: string; state: string; address: string };
export type Paid = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayWindow = { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void };

export const NO_BUYER: Buyer = { name: "", gstin: "", state: "", address: "" };
export const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const payBox = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50";

export async function openRazorpay(options: Record<string, unknown>): Promise<RazorpayWindow> {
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

/** The first two numbers of a GST number are the state */
const stateOf = (b: Buyer) => (b.gstin.trim().length === 15 ? b.gstin.trim().slice(0, 2) : b.state);
export const buyerFilled = (b: Buyer) => !!b.name.trim() && !!stateOf(b);

export function BuyerFields({ buyer, onChange }: { buyer: Buyer; onChange: (b: Buyer) => void }) {
  const set = (k: keyof Buyer) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...buyer, [k]: e.target.value });
  return (
    <>
      <p className="mt-5 text-sm font-bold text-slate-900">Who is the bill for?</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Name or company<input value={buyer.name} onChange={set("name")} maxLength={150} className={payBox} /></label>
        <label className="text-xs font-semibold text-slate-600">GST number (optional)<input value={buyer.gstin} onChange={set("gstin")} maxLength={15} placeholder="Only if you have one" className={`${payBox} uppercase placeholder:normal-case`} /></label>
        <label className="text-xs font-semibold text-slate-600">State
          <select value={stateOf(buyer)} onChange={set("state")} disabled={buyer.gstin.trim().length === 15} className={payBox}>
            <option value="">Choose your state</option>
            {STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Address (optional)<input value={buyer.address} onChange={set("address")} maxLength={300} className={payBox} /></label>
      </div>
    </>
  );
}
