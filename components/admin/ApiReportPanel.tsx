"use client";
/** Admin Panel → REST API → Report: every call of every key. */
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, Send, XCircle } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { AreaChart, ChartCard, StatCard } from "@/components/ui/Charts";
import { card, field, plainBtn } from "@/components/ui/Shell";

type Call = { id: string; at: string; method: string; path: string; ok: boolean; status: number; error: string; ip: string; ms: number; key: string; prefix: string; user: string; customer: string; message: { status: string; error: string } | null };
type Report = { success: boolean; daily: { day: string; ok: number; failed: number }[]; ok: number; failed: number; total: number; page: number; pages: number; calls: Call[] };
type Key = { id: string; user: string; name: string; off: boolean };

export default function ApiReportPanel() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [f, setF] = useState<{ key: string; days: string; result: string; q: string; page: number } | null>(null);
  const [d, setD] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setF({ key: new URLSearchParams(window.location.search).get("key") || "", days: "7", result: "", q: "", page: 1 }), 0);
    call<{ success: boolean; keys: Key[] }>("/api/admin/api-keys").then((x) => setKeys(x.keys)).catch((e) => setError(e.message));
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!f) return;
    let old = false;
    const t = setTimeout(() => {
      setLoading(true);
      call<Report>(`/api/admin/api-report?${new URLSearchParams({ ...f, page: String(f.page) })}`)
        .then((x) => { if (!old) { setD(x); setError(""); } }).catch((e) => { if (!old) setError(e.message); }).finally(() => { if (!old) setLoading(false); });
    }, 250);
    return () => { old = true; clearTimeout(t); };
  }, [f, again]);

  const set = (x: Partial<NonNullable<typeof f>>) => f && setF({ ...f, page: 1, ...x });
  const box = `${field} !mt-0 !w-auto`;
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {f && <div className="flex flex-wrap gap-3">
        <select aria-label="API key" value={f.key} onChange={(e) => set({ key: e.target.value })} className={`${box} max-w-full`}>
          <option value="">All API keys</option>
          {keys.map((k) => <option key={k.id} value={k.id}>{k.user}: {k.name}{k.off ? " (off)" : ""}</option>)}
        </select>
        <select aria-label="Time" value={f.days} onChange={(e) => set({ days: e.target.value })} className={box}><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="0">Lifetime</option></select>
        <select aria-label="Result" value={f.result} onChange={(e) => set({ result: e.target.value })} className={box}><option value="">Success and failed</option><option value="ok">Success only</option><option value="failed">Failed only</option></select>
        <input aria-label="Search calls" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search an address or a mistake" className={`${box} min-w-[220px] flex-1`} />
        <button type="button" onClick={() => setAgain(again + 1)} className={`${plainBtn} !py-2`}><RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh</button>
      </div>}
      {!d ? !error && <div role="status" aria-label="Loading the report" className="flex justify-center py-16"><Loader2 className="animate-spin text-slate-400" /></div> : <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label="Submitted" value={d.ok + d.failed} icon={Send} tone="sky" />
          <StatCard label="Success" value={d.ok} icon={CheckCircle2} tone="emerald" />
          <StatCard label="Failed" value={d.failed} icon={XCircle} tone="rose" />
        </div>
        {d.daily.length > 1 && <ChartCard title={d.daily[0].day.length === 7 ? "Calls per month" : "Calls per day"}><AreaChart labels={d.daily.map((x) => new Date(x.day).toLocaleDateString("en-IN", x.day.length === 7 ? { month: "short", year: "numeric", timeZone: "UTC" } : { day: "2-digit", month: "short", timeZone: "UTC" }))} series={[{ name: "Success", data: d.daily.map((x) => x.ok), color: "#10b981" }, { name: "Failed", data: d.daily.map((x) => x.failed), color: "#ef4444" }]} /></ChartCard>}
        {!d.calls.length ? <p className={`${card} py-12 text-center text-sm text-slate-600`}>No calls in this time.</p> : (
          <div className={`${card} overflow-x-auto !p-0`}>
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-xs text-slate-600">{["Time", "Customer and key", "Call", "Result", "WhatsApp message", "From"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100 align-top text-slate-700">
                {d.calls.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-4 py-3">{new Date(c.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", second: "2-digit" })}</td>
                    <td className="px-4 py-3"><span className="font-semibold text-slate-900">{c.user}</span><span className="block text-xs text-slate-600">{c.key}{c.prefix && `, ${c.prefix}…`}</span>{c.customer && <span className="block text-xs text-slate-600">For their customer {c.customer}</span>}</td>
                    <td className="px-4 py-3"><code className="break-all text-[13px]"><b>{c.method}</b> {c.path}</code></td>
                    <td className="max-w-[260px] px-4 py-3"><span className={`font-semibold ${c.ok ? "text-emerald-700" : "text-red-700"}`}>{c.ok ? "Success" : "Failed"} ({c.status})</span>{c.error && <span className="block break-words text-xs text-slate-600">{c.error}</span>}</td>
                    <td className="max-w-[220px] px-4 py-3">{c.message ? <><span className={`capitalize ${["failed", "invalid", "undelivered"].includes(c.message.status) ? "font-semibold text-red-700" : ""}`}>{c.message.status}</span>{c.message.error && <span className="block break-words text-xs text-slate-600">{c.message.error}</span>}</> : ""}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{c.ip}<span className="block">{(c.ms / 1000).toFixed(1)} s</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {d.pages > 1 && <div className="flex items-center justify-between text-sm text-slate-700">
          <button type="button" disabled={d.page <= 1 || loading} onClick={() => set({ page: d.page - 1 })} className={plainBtn}>Newer</button>
          <span>Page {d.page} of {d.pages}, {d.total} calls</span>
          <button type="button" disabled={d.page >= d.pages || loading} onClick={() => set({ page: d.page + 1 })} className={plainBtn}>Older</button>
        </div>}
      </>}
      <p className="text-xs text-slate-600">&quot;Success&quot; means the call was accepted. &quot;WhatsApp message&quot; shows what happened to a sent message after that.</p>
    </div>
  );
}
