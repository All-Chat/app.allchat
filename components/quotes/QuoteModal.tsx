"use client";

/** Live Chat: write a quotation and send it. */
import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { Box, field, label } from "@/components/chat/ShareModals";
import { quoteTotal, rupees } from "@/lib/quote-math";

type Line = { name: string; qty: string; price: string };
const KEEP = "ac:quote-tax", empty: Line = { name: "", qty: "1", price: "" };
const num = (s: string) => Number(s) || 0;
const only = (s: string) => s.replace(/[^\d.]/g, "");

export default function QuoteModal({ phone, number, name, open24, onClose, onSent }: { phone: string; number: string; name: string; open24: boolean; onClose: () => void; onSent: () => void }) {
  const [items, setItems] = useState<Line[]>([empty]);
  const [discount, setDiscount] = useState("");
  const [tax, setTax] = useState("");
  const [note, setNote] = useState("");
  const [validUntil, setValid] = useState("");
  const [payLink, setPayLink] = useState(true);
  // The same tax is used again and again
  useEffect(() => { const t = setTimeout(() => { try { setTax(localStorage.getItem(KEEP) || ""); } catch { /* private window */ } }, 0); return () => clearTimeout(t); }, []);
  const set = (i: number, change: Partial<Line>) => setItems((l) => l.map((x, k) => (k === i ? { ...x, ...change } : x)));
  const clean = items.map((i) => ({ name: i.name, qty: num(i.qty), price: num(i.price) })), t = quoteTotal(clean, num(discount), num(tax));
  return (
    <Box title="Send a quotation" sub={`To ${name || `+${phone}`}`} button={`Send${t.total ? ` ${rupees(t.total)}` : ""}`} wide open24={open24} onClose={onClose} ready={t.total >= 1 && clean.every((i) => i.name.trim() && i.qty > 0)} onSend={async () => {
      const r = await call<{ success: boolean; no: number }>("/api/quotes", "POST", { phone, number, name, items: clean, discount: num(discount), tax: num(tax), note, validUntil, payLink });
      try { localStorage.setItem(KEEP, tax); } catch { /* not important */ }
      toast.success(`Quotation ${r.no} was sent`);
      onSent();
    }}>
      <ul className="mt-3 space-y-3">
        {items.map((i, k) => (
          <li key={k} className="grid grid-cols-[1fr_4rem_6rem_1.75rem] items-end gap-2">
            <label className="text-xs font-semibold text-gray-600">{k === 0 && "What"}<input autoFocus={k === 0} aria-label={`Line ${k + 1}, what`} value={i.name} maxLength={120} onChange={(e) => set(k, { name: e.target.value })} placeholder="Wall painting" className={field} /></label>
            <label className="text-xs font-semibold text-gray-600">{k === 0 && "How many"}<input inputMode="decimal" aria-label={`Line ${k + 1}, how many`} value={i.qty} onChange={(e) => set(k, { qty: only(e.target.value) })} className={field} /></label>
            <label className="text-xs font-semibold text-gray-600">{k === 0 && "Price each, ₹"}<input inputMode="decimal" aria-label={`Line ${k + 1}, price`} value={i.price} onChange={(e) => set(k, { price: only(e.target.value) })} placeholder="500" className={field} /></label>
            <button type="button" disabled={items.length === 1} onClick={() => setItems((l) => l.filter((_, x) => x !== k))} aria-label={`Remove line ${k + 1}`} className="mb-2 rounded p-1 text-gray-500 hover:text-red-600 disabled:opacity-30"><X size={16} /></button>
          </li>
        ))}
      </ul>
      {items.length < 50 && <button type="button" onClick={() => setItems((l) => [...l, empty])} className="mt-2 flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"><Plus size={14} /> Add a line</button>}
      <div className="grid grid-cols-3 gap-3">
        <label className={label}>Discount, ₹<input inputMode="decimal" value={discount} onChange={(e) => setDiscount(only(e.target.value))} placeholder="0" className={field} /></label>
        <label className={label}>Tax, %<input inputMode="decimal" value={tax} onChange={(e) => setTax(only(e.target.value))} placeholder="18" className={field} /></label>
        <label className={label}>Valid until<input type="date" value={validUntil} onChange={(e) => setValid(e.target.value)} className={field} /></label>
      </div>
      <label className={label}>Note for the customer<textarea rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Work starts 3 days after you accept." className={field} /></label>
      <label className="mt-3 flex items-start gap-2 text-sm text-gray-800"><input type="checkbox" checked={payLink} onChange={(e) => setPayLink(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>Send a payment link when the customer accepts<span className="block text-xs text-gray-600">Needs your Razorpay keys in E-commerce → Order settings.</span></span></label>
      <p className="mt-3 text-right text-sm text-gray-700">{(t.off > 0 || t.taxed > 0) && <span className="block text-xs">{rupees(t.sum)}{t.off > 0 && ` - ${rupees(t.off)}`}{t.taxed > 0 && ` + ${rupees(t.taxed)} tax`}</span>}Total <b className="text-lg text-gray-900">{rupees(t.total)}</b></p>
    </Box>
  );
}
