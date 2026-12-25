"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, FileText, MessageCircle, Search } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, plainBtn } from "@/components/ui/Shell";
import { rupees } from "@/lib/quote-math";

type Quote = { _id: string; no: number; name: string; phone: string; phoneNumberId: string; items: { name: string }[]; total: number; status: string; validUntil: string | null; payNote: string; token: string; createdByName: string; createdAt: string };
type Data = { success: boolean; quotes: Quote[]; sums: Record<string, { n: number; total: number }> };
const STATES: [string, string, string][] = [["sent", "Waiting", "bg-amber-50 text-amber-800"], ["accepted", "Accepted", "bg-sky-50 text-sky-800"], ["paid", "Paid", "bg-emerald-50 text-emerald-800"], ["declined", "Not accepted", "bg-red-50 text-red-700"], ["cancelled", "Taken back", "bg-slate-100 text-slate-700"]];

export default function QuotesPage() {
  const [data, setData] = useState<Data | null>(null);
  const [show, setShow] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => call<Data>("/api/quotes").then(setData).catch((e) => toast.error(e.message)), []);
  useEffect(() => { load(); const t = setInterval(() => !document.hidden && load(), 30_000); return () => clearInterval(t); }, [load]);
  const act = async (x: Quote, action: string, done: string, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(x._id);
    try { await call(`/api/quotes/${x._id}`, "PATCH", { action }); toast.success(done); await load(); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const find = q.trim().toLowerCase();
  const rows = (data?.quotes || []).filter((x) => (!show || x.status === show) && (!find || `${x.no} ${x.name} ${x.phone} ${x.items.map((i) => i.name).join(" ")}`.toLowerCase().includes(find)));
  return (
    <Shell loading={!data}>
      {data && (
        <>
          <PageHeader icon={FileText} title="Quotations" description="Prices you sent to customers. Make one in Live Chat with the button “Quotation”." />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {STATES.slice(0, 4).map(([id, name]) => <button key={id} aria-pressed={show === id} onClick={() => setShow(show === id ? "" : id)} className={`${card} text-left hover:border-emerald-300 ${show === id ? "!border-emerald-600" : ""}`}><span className="block text-sm text-slate-600">{name}</span><span className="block text-xl font-bold">{rupees(data.sums[id]?.total || 0)}</span><span className="text-xs text-slate-600">{data.sums[id]?.n || 0} quotation{data.sums[id]?.n === 1 ? "" : "s"}</span></button>)}
          </div>
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by number, name or product" aria-label="Search the quotations" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm" /></div>
          {!rows.length && <p className={`${card} py-12 text-center text-sm text-slate-600`}>{data.quotes.length ? "No quotation fits." : "No quotations yet."}</p>}
          <ul className="space-y-3">
            {rows.map((x) => {
              const s = STATES.find(([id]) => id === x.status)!, over = x.status === "sent" && !!x.validUntil && new Date(x.validUntil) < new Date();
              return (
                <li key={x._id} className={card}>
                  <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-xs text-slate-600">#{x.no} · {new Date(x.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{x.createdByName && ` · ${x.createdByName}`}</p>
                      <p className="break-words font-semibold">{x.name || `+${x.phone}`}</p>
                      <p className="truncate text-sm text-slate-600">{x.items.map((i) => i.name).join(", ")}</p>
                      {x.payNote && x.status === "accepted" && <p className="mt-1 text-xs text-red-700">The payment link was not sent: {x.payNote}</p>}
                    </div>
                    <div className="text-right"><p className="text-lg font-bold">{rupees(x.total)}</p><span className={`inline-block rounded-lg px-2 py-0.5 text-xs font-semibold ${over ? "bg-slate-100 text-slate-700" : s[2]}`}>{over ? "Last day is over" : s[1]}</span></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 [&>*]:!px-3 [&>*]:!py-1.5">
                    <a href={`/quote/${x.token}`} target="_blank" rel="noopener noreferrer" className={plainBtn}><ExternalLink size={14} /> Open</a>
                    <a href={`/chat?phone=${x.phone}&number=${x.phoneNumberId}`} className={plainBtn}><MessageCircle size={14} /> Chat</a>
                    {x.status === "sent" && !over && <button disabled={busy === x._id} onClick={() => act(x, "again", "Sent again")} className={plainBtn}>Send again</button>}
                    {["sent", "accepted"].includes(x.status) && <button disabled={busy === x._id} onClick={() => act(x, "paid", "Marked as paid")} className={plainBtn}>Mark as paid</button>}
                    {["sent", "accepted"].includes(x.status) && <button disabled={busy === x._id} onClick={() => act(x, "cancel", "Taken back", `Take back quotation ${x.no}? The customer can't accept it any more.`)} className={plainBtn}>Take back</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Shell>
  );
}
