/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/* ============================================================================
   DRIP CAMPAIGN REPORTS
   Same tools as Campaign Reports: filter by button reply, Show Only (include) /
   Filter Out (exclude) statuses, search, Google Sheets (combined "All Reports"
   tab or a single sheet per campaign) and Excel download — per step or overall.
   ============================================================================ */

import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import MessageContactButton from "@/components/MessageContactButton";
import Link from "next/link";
import ReportViewSwitch, { ReportTabs } from "@/components/reports/ReportViewSwitch";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import PageLoader from "@/components/ui/PageLoader";
import { BarChart, DonutChart, ChartCard } from "@/components/ui/Charts";
import {
  BarChart3, Loader2, Download, Users, Send, CheckCheck, Eye, XCircle, SkipForward, Reply, Search, RefreshCw,
  LayoutTemplate, MessageSquare, Droplets, Plus, ChevronDown, Check, AlertTriangle, Filter, FilterX, CheckCircle,
  Clock, Ban, FileSpreadsheet, ExternalLink, Link2, X, Layers, ChevronLeft, ChevronRight,
} from "lucide-react";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const fmtDate = (d: any) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "0%");
const STATUSES = ["replied", "read", "delivered", "sent", "pending", "failed", "skipped", "stopped"];

const STATUS_UI: Record<string, { cls: string; icon: React.ReactNode; label: string }> = {
  replied: { cls: "bg-indigo-50 text-indigo-700 border-indigo-200", icon: <MessageSquare size={10} />, label: "Replied" },
  read: { cls: "bg-blue-50 text-blue-700 border-blue-200", icon: <Eye size={10} />, label: "Read" },
  delivered: { cls: "bg-cyan-50 text-cyan-700 border-cyan-200", icon: <CheckCheck size={10} />, label: "Delivered" },
  sent: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: <CheckCircle size={10} />, label: "Sent" },
  pending: { cls: "bg-amber-50 text-amber-700 border-amber-200", icon: <Clock size={10} />, label: "Pending" },
  failed: { cls: "bg-red-50 text-red-700 border-red-200", icon: <XCircle size={10} />, label: "Failed" },
  skipped: { cls: "bg-slate-100 text-slate-600 border-slate-200", icon: <SkipForward size={10} />, label: "Skipped" },
  stopped: { cls: "bg-slate-100 text-slate-500 border-slate-200", icon: <Ban size={10} />, label: "Stopped" },
};

function Stat({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: number | string; sub?: string; tone: string }) {
  return (
    <div className={`rounded-2xl border p-4 ${tone}`}>
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide opacity-80">{icon} {label}</div>
      <div className="text-2xl font-extrabold mt-1">{typeof value === "number" ? value.toLocaleString() : value}</div>
      {sub && <div className="text-xs opacity-70 mt-0.5">{sub}</div>}
    </div>
  );
}

function StatusPill({ status, count }: { status: string; count?: number }) {
  const ui = STATUS_UI[status] || STATUS_UI.pending;
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 whitespace-nowrap ${ui.cls}`}>
      {ui.icon} {ui.label}{status === "replied" && count ? ` (${count})` : ""}
    </span>
  );
}

function ReportsInner() {
  const { status } = useSession();
  const router = useRouter();
  const search = useSearchParams();
  const [campaigns, setCampaigns] = useState<any[] | null>(null);
  const selected = search.get("id") || "";
  const [report, setReport] = useState<any>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  // Filters (same as Campaign Reports)
  const [scope, setScope] = useState<string>("all");
  const [showOnly, setShowOnly] = useState<string[]>([]);
  const [filterOut, setFilterOut] = useState<string[]>([]);
  const [button, setButton] = useState("all");
  const [showButtonDropdown, setShowButtonDropdown] = useState(false);
  const buttonRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [rowsData, setRowsData] = useState<any>(null);
  const [loadingRows, setLoadingRows] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [syncing, setSyncing] = useState<"" | "combined" | "single">("");
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // ---------- Load ----------
  useEffect(() => {
    if (status === "unauthenticated") { window.location.href = "/"; return; }
    if (status !== "authenticated") return;
    fetch("/api/drip-campaigns").then((r) => r.json()).then((d) => {
      const list = (d.campaigns || []).filter((c: any) => c.status !== "draft");
      setCampaigns(list);
      if (!selected && list.length) router.replace(`/drip-campaigns/reports?id=${list[0]._id}`);
    }).catch(() => setCampaigns([]));
  }, [status]);

  const loadReport = () => {
    if (!selected) return;
    setLoadingReport(true);
    fetch(`/api/drip-campaigns/${selected}/report`).then((r) => r.json())
      .then((d) => setReport(d.success ? d : null))
      .catch(() => setReport(null))
      .finally(() => setLoadingReport(false));
  };

  useEffect(() => {
    setReport(null); setRowsData(null); setPage(1); setScope("all"); setShowOnly([]); setFilterOut([]); setButton("all"); setQ(""); setQDebounced("");
    loadReport();
  }, [selected]);

  useEffect(() => { const t = setTimeout(() => setQDebounced(q), 400); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [scope, showOnly, filterOut, button, qDebounced]);
  useEffect(() => { setButton("all"); }, [scope]);

  const filterParams = (extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ scope, button, ...extra });
    if (showOnly.length) p.set("showOnly", showOnly.join(","));
    if (filterOut.length) p.set("filterOut", filterOut.join(","));
    if (qDebounced) p.set("q", qDebounced);
    return p;
  };

  useEffect(() => {
    if (!selected) return;
    setLoadingRows(true);
    fetch(`/api/drip-campaigns/${selected}/rows?${filterParams({ page: String(page), ...(refreshKey ? { fresh: "true" } : {}) })}`)
      .then((r) => r.json()).then((d) => d.success && setRowsData(d)).catch(() => {})
      .finally(() => setLoadingRows(false));
  }, [selected, scope, showOnly, filterOut, button, qDebounced, page, refreshKey]);

  useEffect(() => {
    const close = (e: MouseEvent) => buttonRef.current && !buttonRef.current.contains(e.target as Node) && setShowButtonDropdown(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // ---------- Actions ----------
  const refresh = () => { setRefreshKey((k) => k + 1); loadReport(); };

  const syncSheet = async (mode: "combined" | "single") => {
    if (!selected || syncing) return;
    setSyncing(mode);
    try {
      const res = await fetch(`/api/drip-campaigns/${selected}/sheet`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }),
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.message || "Sheet sync failed");
      setReport((r: any) => r ? { ...r, campaign: { ...r.campaign, [mode === "combined" ? "sheetUrl" : "standaloneSheetUrl"]: d.url } } : r);
      toast.success(mode === "combined" ? "All Reports sheet updated — link below." : d.created ? "Report sheet created — link below." : "Report sheet updated.");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSyncing("");
    }
  };

  const downloadExcel = async (sort: "original" | "latest") => {
    if (!selected) return;
    setDownloading(true);
    try {
      const d = await fetch(`/api/drip-campaigns/${selected}/rows?${filterParams({ download: "true", sort })}`).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Download failed");
      if (!d.rows.length) throw new Error("No contacts match the current filters");
      const c = d.campaign;
      const fields: string[] = c.fieldNames || [];
      const data = d.rows.map((r: any) => {
        const row: any = { Name: r.name || "N/A", "Phone Number": `+${r.phone}` };
        fields.forEach((f) => (row[f] = r.fields?.[f] ?? ""));
        const replyCount = r.steps.reduce((a: number, s: any) => a + s.replies.length, 0);
        row["Overall Status"] = r.overall === "replied" ? `Replied (${replyCount})` : STATUS_UI[r.overall]?.label;
        row["Progress"] = `${Math.min(r.currentStep, c.steps.length)}/${c.steps.length}`;
        row["Contact Status"] = r.enrollmentStatus === "active" ? "In progress" : r.enrollmentStatus === "completed" ? "Finished" : `Stopped${r.stopReason ? ` (${r.stopReason.replace(/_/g, " ")})` : ""}`;
        row["Next Message"] = r.nextRunAt ? fmtDate(r.nextRunAt) : "";
        r.steps.forEach((s: any, i: number) => {
          const n = i + 1;
          row[`Step ${n} Status`] = s.status === "replied" ? `Replied (${s.replies.length})` : STATUS_UI[s.status]?.label;
          row[`Step ${n} Time`] = s.at ? fmtDate(s.at) : "";
          row[`Step ${n} Error`] = s.error || "";
          for (let k = 0; k < 5; k++) {
            row[`Step ${n} Reply ${k + 1}`] = s.replies[k]?.text || "";
            row[`Step ${n} Reply ${k + 1} Time`] = s.replies[k] ? fmtDate(s.replies[k].at) : "";
          }
        });
        return row;
      });
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "Drip Report");
      XLSX.writeFile(wb, `${c.name.replace(/[^a-z0-9-_ ]+/gi, "")}_${sort === "latest" ? "Latest" : "Original"}_Drip_Report.xlsx`);
      setDownloadOpen(false);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setDownloading(false);
    }
  };

  if (status === "loading" || campaigns === null) {
    return <PageLoader />;
  }

  const c = report?.campaign;
  const sc = report?.statusCounts || {};
  const steps = report?.steps || [];
  const totalSent = steps.reduce((a: number, s: any) => a + s.sent, 0);
  const totalDelivered = steps.reduce((a: number, s: any) => a + s.delivered, 0);
  const totalRead = steps.reduce((a: number, s: any) => a + s.read, 0);
  const totalFailed = steps.reduce((a: number, s: any) => a + s.failed, 0);
  const totalSkipped = steps.reduce((a: number, s: any) => a + s.skipped, 0);
  const total = c?.totalContacts || 0;

  const scopeIdx = scope === "all" ? -1 : Number(scope);
  const scopeButtons: string[] = rowsData ? (scope === "all" ? [...new Set<string>(rowsData.buttons.flat())] : rowsData.buttons[scopeIdx] || []) : [];
  const counts = rowsData?.counts || {};
  const isFiltered = showOnly.length || filterOut.length || button !== "all" || qDebounced;

  const pills = (arr: string[], setArr: (v: string[]) => void, on: string, icon: React.ReactNode) => (
    <div className="flex flex-wrap gap-2">
      {STATUSES.map((s) => (
        <button key={s} onClick={() => setArr(arr.includes(s) ? arr.filter((x) => x !== s) : [...arr, s])}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 capitalize ${arr.includes(s) ? on : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"}`}>
          {icon} {s} <span className="opacity-60 font-semibold">{(counts[s] || 0).toLocaleString()}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <ToastContainer position="bottom-right" autoClose={3000} />
      <Sidebar />

      {/* Excel download dialog */}
      {downloadOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4" onClick={() => !downloading && setDownloadOpen(false)}>
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-100" onClick={(e) => e.stopPropagation()}>
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 p-5 relative border-b border-emerald-100">
              <button onClick={() => setDownloadOpen(false)} className="absolute top-3 right-3 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg"><X size={18} /></button>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Download size={18} className="text-emerald-600" /> Download Excel</h2>
              <p className="text-xs text-emerald-700/80 mt-0.5">{isFiltered ? `Only the ${rowsData?.totalFiltered?.toLocaleString() ?? ""} contacts matching your filters` : "All contacts"} · every step and up to 5 replies per step</p>
            </div>
            <div className="p-6 space-y-3">
              <button onClick={() => downloadExcel("original")} disabled={downloading}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 disabled:opacity-50">
                {downloading ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} className="text-blue-500" />} Original Order
              </button>
              <button onClick={() => downloadExcel("latest")} disabled={downloading}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 disabled:opacity-50">
                {downloading ? <Loader2 size={16} className="animate-spin" /> : <Clock size={16} className="text-amber-500" />} Latest Activity First
              </button>
              <a href={`/api/drip-campaigns/${selected}/export`} className="block text-center text-xs text-slate-500 hover:text-emerald-700 underline pt-1">Or download the full CSV (all contacts, no filters)</a>
            </div>
          </div>
        </div>
      )}

      <main className="md:ml-64 p-4 sm:p-6 lg:p-10">
        <div className="max-w-6xl mx-auto space-y-6">
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><BarChart3 className="text-emerald-600" /> Drip Campaign Reports</h1>
              <p className="text-sm text-slate-500 mt-1">Delivery, reads, replies and per-contact progress.</p>
              <ReportTabs active="single" className="mt-3" />
            </div>
            {campaigns.length > 0 && (
              <select value={selected} onChange={(e) => router.replace(`/drip-campaigns/reports?id=${e.target.value}`)}
                className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium w-full lg:w-80">
                {campaigns.map((x) => <option key={x._id} value={x._id}>{x.name} · {x.status}</option>)}
              </select>
            )}
          </header>

          {campaigns.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center bg-white rounded-2xl border border-slate-200">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-500 mb-4"><Droplets size={26} /></div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">No started drip campaigns yet</h3>
              <p className="text-sm text-slate-500 mb-5">Reports appear here once a drip campaign has been started.</p>
              <Link href="/drip-campaigns/create" className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2"><Plus size={16} /> Create Drip Campaign</Link>
            </div>
          )}

          {loadingReport && !report && <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-emerald-600" /></div>}

          {report && c && (
            <>
              {/* Campaign summary + sheet actions */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
                    <span><b className="text-slate-900">{c.name}</b></span>
                    <span className="capitalize">Status: <b>{c.status}</b></span>
                    <span>Started: {fmtDate(c.startAt)}</span>
                    {c.completedAt && <span>Finished: {fmtDate(c.completedAt)}</span>}
                    <span>{c.steps.length} steps</span>
                    {c.senderName && <span className="text-emerald-600 font-medium">Sent by: {c.senderName}</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={refresh} disabled={loadingRows} className="px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                      {loadingRows ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Refresh
                    </button>
                    <button onClick={() => syncSheet("combined")} disabled={!!syncing} title="Adds/updates a tab for this campaign in your connected All Reports Google Sheet"
                      className="px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 bg-indigo-500 text-white hover:bg-indigo-600 disabled:opacity-60">
                      {syncing === "combined" ? <Loader2 size={12} className="animate-spin" /> : c.sheetUrl ? <RefreshCw size={12} /> : <Layers size={12} />}
                      {c.sheetUrl ? "Update Combined Sheet" : "Sync Combined Sheet"}
                    </button>
                    <button onClick={() => syncSheet("single")} disabled={!!syncing} title="Creates/updates a separate Google Sheet just for this campaign"
                      className="px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 bg-purple-500 text-white hover:bg-purple-600 disabled:opacity-60">
                      {syncing === "single" ? <Loader2 size={12} className="animate-spin" /> : c.standaloneSheetUrl ? <RefreshCw size={12} /> : <FileSpreadsheet size={12} />}
                      {c.standaloneSheetUrl ? "Update Single Sheet" : "Export Single Sheet"}
                    </button>
                    <button onClick={() => setDownloadOpen(true)} className="px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 bg-emerald-500 text-white hover:bg-emerald-600">
                      <Download size={12} /> Excel
                    </button>
                  </div>
                </div>
                {(c.sheetUrl || c.standaloneSheetUrl) && (
                  <div className="flex flex-wrap gap-4 pt-1">
                    {c.sheetUrl && <a href={c.sheetUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline"><Link2 size={12} /> All Reports Sheet (combined) <ExternalLink size={10} /></a>}
                    {c.standaloneSheetUrl && <a href={c.standaloneSheetUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs font-bold text-purple-600 hover:underline"><Link2 size={12} /> Campaign Report Sheet (single) <ExternalLink size={10} /></a>}
                  </div>
                )}
              </div>

              {/* KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 ac-stagger">
                <Stat icon={<Users size={14} />} label="Contacts" value={total}
                  sub={`${(sc.active || 0).toLocaleString()} in progress · ${(sc.completed || 0).toLocaleString()} finished`} tone="bg-white border-slate-200 text-slate-800" />
                <Stat icon={<Send size={14} />} label="Messages sent" value={totalSent}
                  sub={`${totalFailed.toLocaleString()} failed · ${totalSkipped.toLocaleString()} skipped`} tone="bg-emerald-50 border-emerald-200 text-emerald-800" />
                <Stat icon={<CheckCheck size={14} />} label="Delivered" value={totalDelivered} sub={`${pct(totalDelivered, totalSent)} of sent`} tone="bg-sky-50 border-sky-200 text-sky-800" />
                <Stat icon={<Eye size={14} />} label="Read" value={totalRead} sub={`${pct(totalRead, totalSent)} of sent`} tone="bg-indigo-50 border-indigo-200 text-indigo-800" />
                <Stat icon={<Reply size={14} />} label="Replied" value={report.replied} sub={`${pct(report.replied, total)} of contacts`} tone="bg-amber-50 border-amber-200 text-amber-800" />
                <Stat icon={<XCircle size={14} />} label="Stopped" value={sc.stopped || 0}
                  sub={Object.entries(report.stopReasons || {}).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ") || "—"} tone="bg-red-50 border-red-200 text-red-800" />
                <Stat icon={<SkipForward size={14} />} label="Opted out" value={c.optedOutCount || 0} sub="Skipped during the campaign" tone="bg-slate-50 border-slate-200 text-slate-700" />
                <Stat icon={<BarChart3 size={14} />} label="Progress" value={pct((sc.completed || 0) + (sc.stopped || 0), total)} sub="Contacts finished or stopped" tone="bg-white border-slate-200 text-slate-800" />
              </div>

              {/* Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <ChartCard className="lg:col-span-2" title="Performance by step" subtitle="How each message in the sequence performed">
                  <BarChart
                    labels={steps.map((s: any) => `Step ${s.index + 1}`)}
                    series={[
                      { name: "Sent", data: steps.map((s: any) => s.sent || 0), color: "#10b981" },
                      { name: "Delivered", data: steps.map((s: any) => s.delivered || 0), color: "#0ea5e9" },
                      { name: "Read", data: steps.map((s: any) => s.read || 0), color: "#6366f1" },
                      { name: "Replied", data: steps.map((s: any) => s.repliedContacts || 0), color: "#f59e0b" },
                    ]}
                  />
                </ChartCard>
                <ChartCard title="Contact status" subtitle="Where every enrolled contact is now">
                  <DonutChart
                    size={150}
                    thickness={18}
                    centerLabel="Contacts"
                    data={Object.entries(sc as Record<string, number>)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([k, v], i) => ({
                        name: k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, " "),
                        value: Number(v),
                        color: ({ active: "#0ea5e9", completed: "#10b981", stopped: "#ef4444", paused: "#f59e0b" } as Record<string, string>)[k] || ["#8b5cf6", "#64748b", "#14b8a6"][i % 3],
                      }))}
                  />
                </ChartCard>
              </div>

              {/* Step funnel */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
                <h2 className="font-bold text-slate-900 mb-4">Step by step</h2>
                <div className="space-y-4">
                  {steps.map((s: any) => {
                    const reached = s.sent + s.failed + s.skipped;
                    return (
                      <div key={s.index}>
                        <div className="flex flex-wrap items-center gap-2 text-sm mb-1.5">
                          <span className="w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold flex items-center justify-center">{s.index + 1}</span>
                          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                            {s.type === "template" ? <LayoutTemplate size={13} className="text-emerald-600" /> : <MessageSquare size={13} className="text-sky-600" />}
                            {s.type === "template" ? s.templateName : (s.text?.length > 50 ? s.text.slice(0, 50) + "…" : s.text)}
                          </span>
                          <span className="ml-auto text-xs text-slate-500">
                            {reached.toLocaleString()} of {total.toLocaleString()} reached this step
                            {s.replies > 0 && ` · ${s.replies.toLocaleString()} repl${s.replies === 1 ? "y" : "ies"} captured`}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
                          {[
                            ["Sent", s.sent, "bg-emerald-500"], ["Delivered", s.delivered, "bg-sky-500"], ["Read", s.read, "bg-indigo-500"],
                            ["Replied", s.repliedContacts || 0, "bg-amber-500"], ["Failed", s.failed, "bg-red-500"], ["Skipped", s.skipped, "bg-slate-400"],
                          ].map(([l, v, bar]) => (
                            <div key={l as string} className="bg-slate-50 rounded-lg p-2">
                              <div className="font-bold text-slate-800">{(v as number).toLocaleString()}</div>
                              <div className="text-slate-500">{l}</div>
                              <div className="h-1.5 bg-slate-200 rounded-full mt-1.5 overflow-hidden">
                                <div className={`h-full ${bar}`} style={{ width: total ? `${Math.min(100, ((v as number) / total) * 100)}%` : "0%" }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Filters */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="sm:w-56">
                    <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 mb-2"><Layers size={12} className="text-emerald-500" /> Report for</label>
                    <select value={scope} onChange={(e) => setScope(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700">
                      <option value="all">Overall (best result per contact)</option>
                      {c.steps.map((s: any, i: number) => <option key={i} value={String(i)}>Step {i + 1} · {s.type === "template" ? s.templateName : "free text"}</option>)}
                    </select>
                  </div>

                  <div className="sm:w-72" ref={buttonRef}>
                    <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 mb-2"><MessageSquare size={12} className="text-indigo-500" /> Filter by Button Reply</label>
                    <div className="relative">
                      <button onClick={() => setShowButtonDropdown((o) => !o)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100">
                        <span className="truncate flex items-center gap-1.5">
                          {button !== "all" && <CheckCircle size={12} className="text-emerald-500 shrink-0" />}
                          {button === "all" ? "All Contacts" : button === "other" ? "Other" : button} ({(rowsData?.totalFiltered ?? 0).toLocaleString()})
                        </span>
                        <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${showButtonDropdown ? "rotate-180" : ""}`} />
                      </button>
                      {showButtonDropdown && (
                        <div className="absolute z-30 top-full left-0 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-xl max-h-72 overflow-y-auto">
                          <button onClick={() => { setButton("all"); setShowButtonDropdown(false); }}
                            className={`w-full text-left px-3 py-2 text-xs font-bold hover:bg-slate-50 flex items-center justify-between ${button === "all" ? "bg-emerald-50 text-emerald-700" : "text-slate-700"}`}>
                            All Contacts {button === "all" && <Check size={12} />}
                          </button>
                          {scopeButtons.length > 0 ? scopeButtons.map((b) => (
                            <button key={b} onClick={() => { setButton(b); setShowButtonDropdown(false); }}
                              className={`w-full text-left px-3 py-2 text-xs font-bold hover:bg-slate-50 flex items-center justify-between border-t border-slate-100 ${button === b ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}>
                              <span className="truncate flex items-center gap-1.5"><MessageSquare size={11} className="text-indigo-400 shrink-0" /> {b}</span>
                              {button === b && <Check size={12} />}
                            </button>
                          )) : (
                            <div className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">
                              {scope === "all" ? "No template buttons in this campaign." : "This step's template has no buttons."}
                            </div>
                          )}
                          <button onClick={() => { setButton("other"); setShowButtonDropdown(false); }}
                            className={`w-full text-left px-3 py-2 text-xs font-bold hover:bg-slate-50 flex items-center justify-between border-t border-slate-200 ${button === "other" ? "bg-amber-50 text-amber-700" : "text-slate-700"}`}>
                            <span className="flex items-center gap-1.5"><AlertTriangle size={11} className="text-amber-500" /> Other</span>
                            {button === "other" && <Check size={12} />}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex-1">
                    <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 mb-2"><Search size={12} className="text-slate-500" /> Search</label>
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, number or sheet field…"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 -mt-2">
                  Button filter looks at the replies captured {scope === "all" ? "after any step" : `after step ${scopeIdx + 1}`}. &quot;Other&quot; = replied, but not with one of the template&apos;s buttons.
                </p>

                <div className="pt-3 border-t border-slate-100">
                  <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 mb-2"><Filter size={12} className="text-emerald-500" /> Show Only (Include)</label>
                  {pills(showOnly, setShowOnly, "bg-emerald-500 text-white border-emerald-500", <CheckCircle size={12} />)}
                </div>
                <div className="pt-3 border-t border-slate-100">
                  <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2 mb-2"><FilterX size={12} className="text-red-500" /> Filter Out (Exclude)</label>
                  {pills(filterOut, setFilterOut, "bg-red-500 text-white border-red-500", <XCircle size={12} />)}
                </div>
                {isFiltered ? (
                  <button onClick={() => { setShowOnly([]); setFilterOut([]); setButton("all"); setQ(""); }} className="text-xs font-semibold text-slate-500 underline">Clear all filters</button>
                ) : null}
              </div>

              {/* Contacts */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span className="font-bold text-slate-800 text-sm">Contacts</span>
                  {rowsData && <span>{rowsData.totalFiltered.toLocaleString()} of {rowsData.total.toLocaleString()} contacts</span>}
                </div>
                {!rowsData || (loadingRows && !rowsData.rows.length) ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-emerald-600" /></div> : (
                  <div className={`overflow-x-auto ${loadingRows ? "opacity-60" : ""}`}>
                    <table className="w-full text-sm min-w-[760px]">
                      <thead className="bg-slate-50">
                        <tr className="text-left text-[10px] font-bold text-slate-500 uppercase">
                          <th className="py-2.5 px-4">Contact</th>
                          {(c.fieldNames || []).map((f: string) => <th key={f} className="pr-3">{f}</th>)}
                          <th className="pr-3">{scope === "all" ? "Overall" : `Step ${scopeIdx + 1}`}</th>
                          {c.steps.map((_: any, i: number) => <th key={i} className="pr-2 text-center">#{i + 1}</th>)}
                          <th className="pr-4">Next</th>
                          <th className="pr-4">Message</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rowsData.rows.length === 0 && (
                          <tr><td colSpan={99} className="text-center py-14 text-slate-400">
                            <Search size={28} className="mx-auto text-slate-200 mb-2" />
                            <p className="text-sm font-semibold text-slate-500">No results found</p>
                            <p className="text-xs">Try changing your filters or search</p>
                          </td></tr>
                        )}
                        {rowsData.rows.map((r: any) => {
                          const replyCount = r.steps.reduce((a: number, s: any) => a + s.replies.length, 0);
                          const isOpen = expanded === r._id;
                          const shown = scope === "all" ? r.overall : r.steps[scopeIdx]?.status;
                          const shownCount = scope === "all" ? replyCount : r.steps[scopeIdx]?.replies.length;
                          return (
                            <Fragment key={r._id}>
                              <tr className={`border-t border-slate-100 ${replyCount ? "cursor-pointer hover:bg-slate-50" : ""}`} onClick={() => replyCount && setExpanded(isOpen ? null : r._id)}>
                                <td className="py-2 px-4">
                                  <div className="font-medium text-slate-800 flex items-center gap-1.5">
                                    {r.name || "—"}
                                    {replyCount > 0 && <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 text-[10px] font-bold"><Reply size={10} /> {replyCount}</span>}
                                  </div>
                                  <div className="text-xs text-slate-400 font-mono">+{r.phone}</div>
                                </td>
                                {(c.fieldNames || []).map((f: string) => <td key={f} className="pr-3 text-slate-600 text-xs">{r.fields?.[f] || "—"}</td>)}
                                <td className="pr-3"><StatusPill status={shown} count={shownCount} /></td>
                                {r.steps.map((s: any, i: number) => {
                                  const cls = s.status === "replied" ? "bg-indigo-100 text-indigo-700" : ["read", "delivered", "sent"].includes(s.status) ? "bg-emerald-100 text-emerald-700"
                                    : s.status === "failed" ? "bg-red-100 text-red-600" : s.status === "skipped" ? "bg-slate-200 text-slate-500" : "bg-slate-100 text-slate-300";
                                  const glyph = s.status === "replied" ? "↩" : s.status === "read" ? "✓✓" : s.status === "delivered" ? "✓✓" : s.status === "sent" ? "✓" : s.status === "failed" ? "✕" : s.status === "skipped" ? "–" : "·";
                                  return (
                                    <td key={i} className="pr-2 text-center">
                                      <span className="relative inline-block">
                                        <span title={`${STATUS_UI[s.status]?.label}${s.at ? ` · ${fmtDate(s.at)}` : ""}${s.error ? ` · ${s.error}` : ""}`}
                                          className={`inline-block min-w-6 h-6 px-1 leading-6 rounded-md text-[10px] font-bold ${cls} ${s.status === "read" ? "!text-blue-600" : ""}`}>{glyph}</span>
                                        {s.replies.length > 0 && <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] font-bold leading-4">{s.replies.length}</span>}
                                      </span>
                                    </td>
                                  );
                                })}
                                <td className="pr-4 text-xs text-slate-500 whitespace-nowrap">
                                  {r.enrollmentStatus === "active" ? fmtDate(r.nextRunAt) : <span className="capitalize">{r.enrollmentStatus === "completed" ? "Finished" : `Stopped${r.stopReason ? ` (${r.stopReason.replace(/_/g, " ")})` : ""}`}</span>}
                                </td>
                                <td className="pr-4"><MessageContactButton phone={r.phone} /></td>
                              </tr>
                              {isOpen && (
                                <tr className="bg-amber-50/40">
                                  <td colSpan={99} className="px-4 py-3">
                                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                      {r.steps.map((s: any, i: number) => s.replies.length ? (
                                        <div key={i} className="bg-white border border-amber-200 rounded-xl p-3">
                                          <p className="text-xs font-bold text-slate-700 mb-2">Replies after step {i + 1}
                                            <span className="font-normal text-slate-400"> · {c.steps[i]?.type === "template" ? c.steps[i].templateName : "free text"}</span></p>
                                          <ol className="space-y-1.5">
                                            {s.replies.map((rep: any, k: number) => (
                                              <li key={k} className="text-sm">
                                                <span className="inline-block bg-[#e7f7e1] rounded-lg px-2.5 py-1 text-slate-800 whitespace-pre-wrap break-words max-w-full">{rep.text}</span>
                                                <span className="block text-[10px] text-slate-400 mt-0.5">{fmtDate(rep.at)}</span>
                                              </li>
                                            ))}
                                          </ol>
                                          {s.replies.length >= 5 && <p className="text-[10px] text-slate-400 mt-2">Showing the first 5 replies</p>}
                                        </div>
                                      ) : null)}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {rowsData && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-100 text-xs text-slate-500">
                    <span>✓ sent · ✓✓ delivered/read · ↩ replied · ✕ failed · – skipped · orange = replies (first 5 per step) · click a contact to read them</span>
                    {rowsData.totalPages > 1 && (
                      <div className="flex items-center gap-2">
                        <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40"><ChevronLeft size={12} /> Prev</button>
                        <span>Page {rowsData.page} of {rowsData.totalPages}</span>
                        <button disabled={page >= rowsData.totalPages} onClick={() => setPage((p) => p + 1)} className="flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40">Next <ChevronRight size={12} /></button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function DripReportsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ReportViewSwitch type="drip" single={<ReportsInner />} />
    </Suspense>
  );
}
