/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * "All campaigns combined" report, shared by the Campaign, Drip and Sheet report pages.
 * Data: /api/reports/combined (lib/combined-report.ts).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Send, CheckCheck, Eye, MessageCircleReply, XCircle, Layers, RefreshCw, Download, Loader2, ArrowUpDown } from "lucide-react";
import { StatCard, ChartCard, AreaChart, DonutChart, BarList } from "@/components/ui/Charts";

type ReportType = "campaigns" | "drip" | "sheet";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
  { days: 0, label: "All time" },
];

const COLORS = { sent: "#0ea5e9", delivered: "#10b981", read: "#8b5cf6", replied: "#f59e0b", failed: "#ef4444", pending: "#94a3b8" };

const NOUN: Record<ReportType, string> = { campaigns: "campaigns", drip: "drip campaigns", sheet: "sheet campaigns" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

type SortKey = "name" | "createdAt" | "contacts" | "sent" | "delivered" | "read" | "replied" | "failed" | "replyRate";
type Sort = { key: SortKey; dir: 1 | -1 };

function SortTh({ k, sort, setSort, children, right = true }: { k: SortKey; sort: Sort; setSort: (fn: (s: Sort) => Sort) => void; children: any; right?: boolean }) {
  return (
    <th className={`px-3 py-2.5 ${right ? "text-right" : "text-left"}`}>
      <button
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : -1 }))}
        className={`inline-flex items-center gap-1 hover:text-slate-800 ${sort.key === k ? "text-slate-800" : ""}`}
      >
        {children}
        <ArrowUpDown size={10} className="opacity-50" />
      </button>
    </th>
  );
}

export default function CombinedReport({ type }: { type: ReportType }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "createdAt", dir: -1 });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const d = await fetch(`/api/reports/combined?type=${type}&days=${days}`, { cache: "no-store" }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Couldn't load the report");
      setData(d);
    } catch (e: any) {
      setError(e.message || "Couldn't load the report");
    } finally {
      setLoading(false);
    }
  }, [type, days]);

  useEffect(() => {
    load();
  }, [load]);

  // Per-campaign rows with "reached at least" numbers
  const rows = useMemo(() => {
    const list = (data?.campaigns || []).map((c: any) => {
      const sent = c.sent + c.delivered + c.read + c.replied;
      const delivered = c.delivered + c.read + c.replied;
      const read = c.read + c.replied;
      return { ...c, sent, delivered, read, replyRate: pct(c.replied, sent), deliveryRate: pct(delivered, sent) };
    });
    return list.sort((a: any, b: any) => {
      const av = a[sort.key] ?? "";
      const bv = b[sort.key] ?? "";
      return (typeof av === "string" ? av.localeCompare(bv) : av - bv) * sort.dir;
    });
  }, [data, sort]);

  const timeline = useMemo(() => {
    const t: any[] = data?.timeline || [];
    const labels = t.map((d) => new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" }));
    return {
      labels,
      series: [
        { name: "Sent", color: COLORS.sent, data: t.map((d) => d.sent + d.delivered + d.read + d.replied) },
        { name: "Delivered", color: COLORS.delivered, data: t.map((d) => d.delivered + d.read + d.replied) },
        { name: "Read", color: COLORS.read, data: t.map((d) => d.read + d.replied) },
        { name: "Replied", color: COLORS.replied, data: t.map((d) => d.replied) },
        { name: "Failed", color: COLORS.failed, data: t.map((d) => d.failed) },
      ],
    };
  }, [data]);

  const exportExcel = () => {
    const sheetRows = rows.map((r: any) => ({
      Campaign: r.name,
      Status: r.status,
      Created: r.createdAt ? new Date(r.createdAt).toLocaleDateString("en-IN") : "",
      Contacts: r.contacts,
      Sent: r.sent,
      Delivered: r.delivered,
      Read: r.read,
      Replied: r.replied,
      Failed: r.failed,
      Pending: r.pending,
      "Delivery %": r.deliveryRate,
      "Reply %": r.replyRate,
    }));
    const t = data.totals;
    sheetRows.push({
      Campaign: "TOTAL", Status: "", Created: "", Contacts: t.contacts, Sent: t.sent, Delivered: t.delivered, Read: t.read,
      Replied: t.replied, Failed: t.failed, Pending: t.pending, "Delivery %": pct(t.delivered, t.sent), "Reply %": pct(t.replied, t.sent),
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetRows), "Combined report");
    XLSX.writeFile(wb, `${type}-combined-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const t = data?.totals;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">All {NOUN[type]} combined</h2>
          <p className="text-xs text-slate-500">
            Totals across every {NOUN[type].replace(/s$/, "")} created in the chosen period. Delivered and Read include messages that went on to be read or replied.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setDays(r.days)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${days === r.days ? "bg-emerald-500 text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button onClick={load} disabled={loading} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button onClick={exportExcel} disabled={!data || !rows.length} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <Download size={13} /> Excel
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {loading && !data ? (
        <div className="flex h-60 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-400">
          <Loader2 className="animate-spin" size={22} />
        </div>
      ) : t ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Campaigns" value={t.campaigns} icon={Layers} tone="slate" hint={`${t.contacts.toLocaleString("en-IN")} contacts`} />
            <StatCard label="Sent" value={t.sent} icon={Send} tone="sky" hint={`${t.messages.toLocaleString("en-IN")} messages total`} />
            <StatCard label="Delivered" value={t.delivered} icon={CheckCheck} tone="emerald" hint={`${pct(t.delivered, t.sent)}% of sent`} />
            <StatCard label="Read" value={t.read} icon={Eye} tone="violet" hint={`${pct(t.read, t.delivered)}% of delivered`} />
            <StatCard label="Replied" value={t.replied} icon={MessageCircleReply} tone="amber" hint={`${pct(t.replied, t.sent)}% of sent`} />
            <StatCard label="Failed" value={t.failed} icon={XCircle} tone="rose" hint={t.pending ? `${t.pending.toLocaleString("en-IN")} still pending` : `${pct(t.failed, t.messages)}% of all`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ChartCard title="Messages per day" subtitle="By the day each message was sent" className="lg:col-span-2">
              <AreaChart labels={timeline.labels} series={timeline.series} height={240} />
            </ChartCard>
            <ChartCard title="Final status" subtitle="Where every message ended up">
              <div className="flex justify-center">
                <DonutChart
                  centerLabel="messages"
                  centerValue={t.messages.toLocaleString("en-IN")}
                  data={[
                    { name: "Replied", value: data.buckets.replied, color: COLORS.replied },
                    { name: "Read", value: data.buckets.read, color: COLORS.read },
                    { name: "Delivered", value: data.buckets.delivered, color: COLORS.delivered },
                    { name: "Sent", value: data.buckets.sent, color: COLORS.sent },
                    { name: "Failed", value: data.buckets.failed, color: COLORS.failed },
                    { name: "Pending", value: data.buckets.pending, color: COLORS.pending },
                  ].filter((d) => d.value > 0)}
                />
              </div>
            </ChartCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Funnel" subtitle="How many reached each stage">
              <BarList
                items={[
                  { name: "Sent", value: t.sent, color: COLORS.sent },
                  { name: `Delivered (${pct(t.delivered, t.sent)}%)`, value: t.delivered, color: COLORS.delivered },
                  { name: `Read (${pct(t.read, t.sent)}%)`, value: t.read, color: COLORS.read },
                  { name: `Replied (${pct(t.replied, t.sent)}%)`, value: t.replied, color: COLORS.replied },
                ]}
              />
            </ChartCard>
            <ChartCard title="Most replies" subtitle="Top campaigns by replies">
              <BarList
                items={[...rows]
                  .filter((r: any) => r.replied > 0)
                  .sort((a: any, b: any) => b.replied - a.replied)
                  .slice(0, 6)
                  .map((r: any) => ({ name: r.name, value: r.replied, color: COLORS.replied }))}
              />
            </ChartCard>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-900">Every campaign</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <SortTh sort={sort} setSort={setSort} k="name" right={false}>Campaign</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="createdAt" right={false}>Created</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="contacts">Contacts</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="sent">Sent</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="delivered">Delivered</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="read">Read</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="replied">Replied</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="failed">Failed</SortTh>
                    <SortTh sort={sort} setSort={setSort} k="replyRate">Reply %</SortTh>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr><td colSpan={9} className="py-10 text-center text-slate-400">No {NOUN[type]} in this period.</td></tr>
                  ) : (
                    rows.map((r: any) => (
                      <tr key={r.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">{r.name}</p>
                          {r.status && <p className="text-[10px] uppercase tracking-wider text-slate-400">{r.status}</p>}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">{r.createdAt ? new Date(r.createdAt).toLocaleDateString("en-IN") : "—"}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.contacts.toLocaleString("en-IN")}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.sent.toLocaleString("en-IN")}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.delivered.toLocaleString("en-IN")} <span className="text-[10px] text-slate-400">{r.deliveryRate}%</span></td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.read.toLocaleString("en-IN")}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-amber-600">{r.replied.toLocaleString("en-IN")}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-red-500">{r.failed.toLocaleString("en-IN")}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.replyRate}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {rows.length > 1 && (
                  <tfoot className="bg-slate-50 font-bold text-slate-900">
                    <tr>
                      <td className="px-3 py-2.5" colSpan={2}>Total</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{t.contacts.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{t.sent.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{t.delivered.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{t.read.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-amber-600">{t.replied.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-red-500">{t.failed.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{pct(t.replied, t.sent)}%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
