"use client";

/** Admin Panel → Bills. One form to fill in once, then the list of bills. */
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Building2, CheckCircle2, Download, FileSpreadsheet, FileText, FolderDown, Loader2, Search } from "lucide-react";
import { toast } from "react-toastify";

type Row = { orderId: string; user: string; billNo: string; amount: number; gst: number; total: number; paidAt: string; buyer?: { name: string }; kind?: string; plan?: { name?: string }; discount?: number; coupon?: { code?: string; lost?: boolean } };
type Data = {
  seller: Record<string, string>; gstPercent: number; prefix: string;
  ready: { razorpay: boolean; seller: boolean }; bills: Row[]; total: number; page: number; pages: number; sum: { amount: number; gst: number };
};
const URL = "/api/admin/bills";
/** This month and the 35 before it, newest first: ["2026-12", "December 2026"] */
const months = () =>
  Array.from({ length: 36 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, d.toLocaleDateString("en-IN", { month: "long", year: "numeric" })];
  });
const small = "flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
const label = "block text-sm font-semibold text-slate-700";
const main = "flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400";

async function send(body: Record<string, unknown>) {
  const d = await (await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  if (!d.success) throw new Error(d.message || "Something went wrong. Please try again.");
}

function Card({ icon: Icon, title, text, done, children }: { icon: typeof Building2; title: string; text: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Icon size={19} /></span>
        <div className="flex-1"><h2 className="font-bold text-slate-900">{title}</h2><p className="text-sm text-slate-500">{text}</p></div>
        <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${done ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{done ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />} {done ? "Done" : "Fill in"}</span>
      </div>
      {children}
    </section>
  );
}

function CompanyForm({ d, onSaved }: { d: Data; onSaved: () => void }) {
  const [v, setV] = useState<Record<string, string>>({ name: "", gstin: "", address: "", email: "", phone: "", ...d.seller, sac: d.seller.sac || "998319", gstPercent: String(d.gstPercent), prefix: d.prefix });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = (k: string, name: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <label className={`${label} ${wide ? "sm:col-span-2" : ""}`}>{name}<input value={v[k] || ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...more} className={`${box} ${more.className || ""}`} /></label>
  );
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await send({ action: "seller", ...v });
      toast.success("Company details saved");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field("name", "Company name on the bill", { maxLength: 150 }, true)}
        {field("gstin", "Your GST number", { maxLength: 15, placeholder: "15 letters and numbers", className: "uppercase placeholder:normal-case" })}
        {field("gstPercent", "GST percent", { inputMode: "decimal" })}
        {field("address", "Company address", { maxLength: 300 }, true)}
        {field("email", "Email on the bill (optional)", { type: "email" })}
        {field("phone", "Phone on the bill (optional)", { maxLength: 30 })}
        {field("sac", "Service code (SAC)", { maxLength: 8 })}
        {field("prefix", "Bill number starts with", { maxLength: 4, className: "uppercase" })}
      </div>
      <p className="text-xs text-slate-500">A bill number looks like {(v.prefix || "AC").toUpperCase()}/26-27/0001. Ask your accountant if the service code is right for you.</p>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className={main}>{busy && <Loader2 size={16} className="animate-spin" />} Save company</button>
    </form>
  );
}

export default function BillsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [page, setPage] = useState(1);
  const [monthList] = useState(months);
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [getting, setGetting] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const x = await (await fetch(`${URL}?${new URLSearchParams({ page: String(page), month, q })}`, { cache: "no-store" })).json();
      if (!x.success) throw new Error(x.message);
      setD(x);
    } catch (e) {
      setError((e as Error).message || "Could not load the bills. Please reload the page.");
    }
  }, [page, month, q]);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  if (!d) return error ? <p role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p> : <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-emerald-600" /></div>;

  const download = async (type: "zip" | "excel") => {
    setGetting(type);
    try {
      const r = await fetch(`${URL}/download?month=${month}&type=${type}`, { cache: "no-store" });
      if (!r.ok) throw new Error(await r.text());
      const link = document.createElement("a");
      link.href = window.URL.createObjectURL(await r.blob());
      link.download = `Bills-${month}.${type === "zip" ? "zip" : "xlsx"}`;
      link.click();
      setTimeout(() => window.URL.revokeObjectURL(link.href), 10_000);
    } catch (e) {
      toast.error((e as Error).message || "The download did not work. Please try again.");
    } finally {
      setGetting("");
    }
  };
  const problem = !d.ready.razorpay ? "The Razorpay key is missing on this server, so nobody can add balance." : !d.ready.seller ? "Fill in your company first. Until then, clients don't see Add balance." : "";
  // Filled in once: after that the bills come first
  const done = d.ready.seller;
  const form = <Card icon={Building2} title="Your company" text="This is printed on every bill." done={done}><CompanyForm d={d} onSaved={load} /></Card>;
  return (
    <div className="space-y-5">
      {problem && <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertCircle size={18} className="mt-0.5 shrink-0" /> {problem}</p>}
      {!done && form}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-5">
          <h2 className="font-bold text-slate-900">All online payments <span className="font-normal text-slate-400">{d.total}</span></h2>
          <p className="text-sm text-slate-500">Before GST <b className="text-slate-900">{inr(d.sum.amount)}</b> · GST collected <b className="text-slate-900">{inr(d.sum.gst)}</b></p>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/60 p-4">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or bill number" aria-label="Search bills" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-400" />
          </div>
          <select value={month} onChange={(e) => { setMonth(e.target.value); setPage(1); }} aria-label="Month" className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700">
            <option value="">All months</option>
            {monthList.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          {month ? (
            <>
              <button onClick={() => download("zip")} disabled={!!getting || !d.bills.length} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400">{getting === "zip" ? <Loader2 size={16} className="animate-spin" /> : <FolderDown size={16} />} Download all bills</button>
              <button onClick={() => download("excel")} disabled={!!getting || !d.bills.length} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{getting === "excel" ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />} Excel list</button>
            </>
          ) : <p className="text-xs text-slate-500">Choose a month to download all its bills at once.</p>}
        </div>
        {!d.bills.length ? <p className="p-10 text-center text-sm text-slate-500">{month || q ? "No bills found." : "Nobody has added balance online yet."}</p> : (
          <ul className="divide-y divide-slate-100">
            {d.bills.map((r) => (
              <li key={r.orderId} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3">
                <div className="min-w-0 flex-1 basis-52"><p className="text-sm font-semibold text-slate-900">{r.user}</p><p className="truncate text-xs text-slate-500">{r.kind === "plan" ? `${r.plan?.name || ""} plan` : "Balance"}{r.discount && !r.coupon?.lost ? ` · ${r.coupon?.code} (${inr(r.discount)} off)` : ""} · {r.billNo || "No bill"} · {new Date(r.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{r.buyer?.name && r.buyer.name !== r.user ? ` · ${r.buyer.name}` : ""}</p></div>
                <p className="text-right text-sm"><b className="tabular-nums text-slate-900">{inr(r.total)}</b><span className="block text-xs text-slate-500">{inr(r.amount)} + {inr(r.gst)} GST</span></p>
                {r.billNo && (
                  <div className="flex gap-2">
                    <a href={`/api/recharge/bill?order=${encodeURIComponent(r.orderId)}`} target="_blank" rel="noopener" className={small}><FileText size={14} /> Open</a>
                    <a href={`/api/recharge/bill?download=1&order=${encodeURIComponent(r.orderId)}`} className={small}><Download size={14} /> Download</a>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {d.pages > 1 && <div className="flex items-center justify-center gap-4 border-t border-slate-100 p-3 text-sm text-slate-600"><button onClick={() => setPage(page - 1)} disabled={page <= 1} className="font-semibold disabled:opacity-40">Newer</button> Page {d.page} of {d.pages} <button onClick={() => setPage(page + 1)} disabled={page >= d.pages} className="font-semibold disabled:opacity-40">Older</button></div>}
      </section>
      {done && (
        <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="cursor-pointer font-bold text-slate-900">Your company details <span className="ml-1 text-sm font-normal text-slate-500">Open to change them</span></summary>
          <div className="mt-4">{form}</div>
        </details>
      )}
    </div>
  );
}
