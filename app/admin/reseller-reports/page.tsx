/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Reseller Reports (AllChat admin): every reseller, and for each one a full activity
 * timeline across the reseller, its team, its customers and their sub-users.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3, Search, Loader2, Users, Phone, FileText, Megaphone, Wallet, Clock, AlertTriangle, CheckCircle2,
  XCircle, Info, LogIn, Sheet, Plug, Workflow, UserCog, Download, RefreshCw, Globe, ChevronRight, Shield,
  CalendarDays, Filter, ArrowLeft,
} from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import Sidebar from "@/components/Sidebar";

type Reseller = {
  _id: string; name: string; brand: string; domain: string; accountStatus: string; balance: number;
  maxCustomers: number; customers: number; subUsers: number; numbers: number; failedNumbers: number;
  templates: number; campaigns: number; lastActivity: { at: string; text: string } | null; createdAt: string | null;
};
type EventRow = {
  id: string; at: string; userId: string; userName: string; role: string; category: string;
  status: "success" | "failed" | "info"; title: string; detail?: string; actor?: string;
};
type Account = {
  _id: string; name: string; role: string; accountStatus: string; createdAt: string | null; planExpiry: string | null;
  balance: number | null; numbers: number; failedNumbers: number; templates: number; campaigns: number;
  googleSheets: boolean; lastLogin: string | null;
};

const CATEGORIES: { id: string; label: string; icon: any }[] = [
  { id: "all", label: "All", icon: BarChart3 },
  { id: "failed", label: "Failures", icon: AlertTriangle },
  { id: "login", label: "Logins", icon: LogIn },
  { id: "account", label: "Accounts", icon: UserCog },
  { id: "whatsapp", label: "WhatsApp", icon: Phone },
  { id: "templates", label: "Templates", icon: FileText },
  { id: "campaigns", label: "Campaigns", icon: Megaphone },
  { id: "sheets", label: "Sheets", icon: Sheet },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "automation", label: "Automation", icon: Workflow },
  { id: "billing", label: "Wallet", icon: Wallet },
];
const CAT_ICON: Record<string, any> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.icon]));
const ROLE_STYLE: Record<string, string> = {
  Reseller: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Reseller team": "bg-teal-50 text-teal-700 border-teal-200",
  Customer: "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Customer sub-user": "bg-sky-50 text-sky-700 border-sky-200",
};

const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(n || 0);
const time = (d: string) => new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const ago = (d?: string | null) => {
  if (!d) return "never";
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString("en-IN");
};

export default function ResellerReportsPage() {
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [denied, setDenied] = useState(false);
  const [denyCode, setDenyCode] = useState("");
  const [listQ, setListQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const [tab, setTab] = useState<"activity" | "accounts">("activity");
  const [report, setReport] = useState<any>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);
  const [category, setCategory] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  // ---- Reseller list ----
  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/reseller-reports", { cache: "no-store" });
      if (res.status === 403 || res.status === 401) {
        const d = await res.json().catch(() => ({}));
        setDenyCode(d?.code || "");
        setDenied(true);
        return;
      }
      const d = await res.json();
      if (d.success) {
        setResellers(d.resellers || []);
        const fromUrl = new URLSearchParams(window.location.search).get("reseller");
        setSelected((cur) => cur || fromUrl || null);
      }
    } finally {
      setLoadingList(false);
    }
  }, []);
  useEffect(() => { loadList(); }, [loadList]);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const query = useCallback(
    (p: number, limit = 50) => {
      const sp = new URLSearchParams({ resellerId: selected || "", page: String(p), limit: String(limit) });
      if (category === "failed") sp.set("status", "failed");
      else if (category !== "all") sp.set("category", category);
      if (userFilter !== "all") sp.set("userId", userFilter);
      if (qDebounced) sp.set("q", qDebounced);
      if (from) sp.set("from", from);
      if (to) sp.set("to", to);
      return `/api/admin/reseller-reports?${sp.toString()}`;
    },
    [selected, category, userFilter, qDebounced, from, to]
  );

  // ---- One reseller's report (first page; reloads when filters change) ----
  useEffect(() => {
    if (!selected) return;
    let alive = true;
    setLoadingReport(true);
    setPage(1);
    fetch(query(1), { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive || !d.success) return;
        setReport(d);
        setEvents(d.events || []);
      })
      .finally(() => alive && setLoadingReport(false));
    const url = new URL(window.location.href);
    url.searchParams.set("reseller", selected);
    window.history.replaceState(null, "", url.toString());
    return () => { alive = false; };
  }, [selected, query]);

  const loadMore = async () => {
    const next = page + 1;
    setLoadingReport(true);
    try {
      const d = await fetch(query(next), { cache: "no-store" }).then((r) => r.json());
      if (d.success) {
        setEvents((e) => [...e, ...(d.events || [])]);
        setPage(next);
      }
    } finally {
      setLoadingReport(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows: EventRow[] = [];
      for (let p = 1; p <= 25; p++) {
        const d = await fetch(query(p, 200), { cache: "no-store" }).then((r) => r.json());
        if (!d.success) break;
        rows.push(...(d.events || []));
        if (p >= (d.pagination?.totalPages || 1)) break;
      }
      const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv = [
        ["Date", "Time", "Account", "Role", "Category", "Status", "Event", "Details", "Done by"].join(","),
        ...rows.map((e) => [new Date(e.at).toLocaleDateString("en-IN"), time(e.at), e.userName, e.role, e.category, e.status, e.title, e.detail || "", e.actor || ""].map(esc).join(",")),
      ].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${report?.reseller?.name || "reseller"}-activity.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setExporting(false);
    }
  };

  const filteredResellers = useMemo(
    () => resellers.filter((r) => !listQ.trim() || `${r.name} ${r.brand} ${r.domain}`.toLowerCase().includes(listQ.trim().toLowerCase())),
    [resellers, listQ]
  );
  const grouped = useMemo(() => {
    const out: { day: string; items: EventRow[] }[] = [];
    for (const e of events) {
      const d = day(e.at);
      if (!out.length || out[out.length - 1].day !== d) out.push({ day: d, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  }, [events]);

  const accounts: Account[] = report?.accounts || [];
  const counts = report?.counts || {};
  const sel = resellers.find((r) => r._id === selected);

  if (denied) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Sidebar />
        <main className="md:ml-64 p-6 lg:p-10">
          <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Shield className="mx-auto mb-3 text-slate-300" size={32} />
            <p className="font-semibold text-slate-900">
              {denyCode === "2fa" ? "Turn on two-factor authentication first" : denyCode === "relogin" ? "Please log in again" : "Reseller Reports are only for the AllChat admin account."}
            </p>
            {denyCode === "2fa" && <p className="mt-1 text-sm text-slate-500">Set it up in Settings → Security, then come back.</p>}
            {denyCode === "relogin" && <p className="mt-1 text-sm text-slate-500">Admin logins last 12 hours. Log out and log in again.</p>}
            <Link href={denyCode === "2fa" ? "/settings#security" : "/dashboard"} className="mt-4 inline-block text-sm font-semibold text-emerald-600 hover:underline">
              {denyCode === "2fa" ? "Go to Settings → Security" : "Back to dashboard"}
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />
      <main className="md:ml-64">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          <AdminNav />
          {/* Header */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-lg shadow-indigo-200">
                <BarChart3 size={20} />
              </span>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">Reseller Reports</h1>
                <p className="text-xs text-slate-500 sm:text-sm">Everything your resellers and their customers do, in one timeline.</p>
              </div>
            </div>
            <button onClick={() => loadList()} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold shadow-sm hover:bg-slate-50">
              <RefreshCw size={14} className={loadingList ? "animate-spin" : ""} /> Refresh
            </button>
          </div>

          <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
            {/* ===== Reseller list ===== */}
            <aside className={`${selected ? "hidden lg:block" : ""} space-y-3`}>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={listQ} onChange={(e) => setListQ(e.target.value)} placeholder="Search resellers…" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20" />
              </div>
              {loadingList ? (
                <div className="flex justify-center py-16"><Loader2 className="animate-spin text-indigo-500" /></div>
              ) : filteredResellers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  <Users className="mx-auto mb-2 text-slate-300" />
                  {resellers.length ? "No resellers match." : <>No resellers yet. Turn one on in <Link href="/admin/billing" className="font-semibold text-indigo-600">Admin Panel</Link> → Manage → Reseller.</>}
                </div>
              ) : (
                <div className="space-y-2.5 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:pr-1">
                  {filteredResellers.map((r) => {
                    const active = r._id === selected;
                    return (
                      <button
                        key={r._id}
                        onClick={() => { setSelected(r._id); setUserFilter("all"); setCategory("all"); setTab("activity"); }}
                        className={`w-full rounded-2xl border bg-white p-4 text-left shadow-sm transition-all hover:shadow-md ${active ? "border-indigo-400 ring-2 ring-indigo-500/15" : "border-slate-200"}`}
                      >
                        <div className="flex items-start gap-3">
                          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white ${r.accountStatus === "active" ? "bg-gradient-to-br from-emerald-400 to-teal-500" : "bg-gradient-to-br from-slate-400 to-slate-500"}`}>
                            {r.name.slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-bold">{r.name}</p>
                              {r.accountStatus !== "active" && <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-600">{r.accountStatus}</span>}
                            </div>
                            {(r.brand || r.domain) && (
                              <p className="flex items-center gap-1 truncate text-[11px] text-slate-500"><Globe size={10} /> {r.brand}{r.domain ? ` · ${r.domain}` : ""}</p>
                            )}
                          </div>
                          <ChevronRight size={16} className={`mt-2 shrink-0 ${active ? "text-indigo-500" : "text-slate-300"}`} />
                        </div>
                        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
                          <Mini label="Customers" value={`${r.customers}/${r.maxCustomers}`} />
                          <Mini label="Numbers" value={r.numbers} warn={r.failedNumbers ? `${r.failedNumbers} failed` : ""} />
                          <Mini label="Templates" value={r.templates} />
                          <Mini label="Campaigns" value={r.campaigns} />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="flex items-center gap-1"><Wallet size={11} /> {inr(r.balance)}</span>
                          <span className="flex items-center gap-1 truncate"><Clock size={11} /> {r.lastActivity ? ago(r.lastActivity.at) : "no activity yet"}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* ===== Report ===== */}
            <section className={`${selected ? "" : "hidden lg:block"} min-w-0`}>
              {!selected ? (
                <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white text-center">
                  <BarChart3 className="mb-3 text-slate-300" size={36} />
                  <p className="font-semibold">Pick a reseller</p>
                  <p className="mt-1 max-w-sm text-sm text-slate-500">See every login, number setup, template, campaign and change made by the reseller and its customers.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Title + tiles */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setSelected(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden" aria-label="Back"><ArrowLeft size={18} /></button>
                        <div>
                          <h2 className="text-lg font-extrabold">{report?.reseller?.name || sel?.name}</h2>
                          <p className="text-xs text-slate-500">{report?.reseller?.domain ? `${report.reseller.brand || ""} · ${report.reseller.domain}` : "No white label domain"}</p>
                        </div>
                      </div>
                      <Link href="/admin/billing" className="text-xs font-semibold text-indigo-600 hover:underline">Manage in Admin Panel →</Link>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
                      <Tile icon={Users} label="Customers" value={`${accounts.filter((a) => a.role === "Customer").length}/${report?.reseller?.maxCustomers ?? sel?.maxCustomers ?? 0}`} tone="indigo" />
                      <Tile icon={UserCog} label="Sub-users & team" value={accounts.filter((a) => a.role === "Customer sub-user" || a.role === "Reseller team").length} tone="sky" />
                      <Tile icon={Phone} label="Numbers" value={accounts.reduce((n, a) => n + a.numbers, 0)} tone="emerald" />
                      <Tile icon={AlertTriangle} label="Failed setups" value={accounts.reduce((n, a) => n + a.failedNumbers, 0)} tone="red" />
                      <Tile icon={FileText} label="Templates" value={accounts.reduce((n, a) => n + a.templates, 0)} tone="violet" />
                      <Tile icon={Megaphone} label="Campaigns" value={accounts.reduce((n, a) => n + a.campaigns, 0)} tone="amber" />
                      <Tile icon={Wallet} label="Wallet" value={inr(report?.reseller?.balance ?? sel?.balance ?? 0)} tone="teal" />
                    </div>
                  </div>

                  {/* Tabs */}
                  <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm w-fit">
                    {(["activity", "accounts"] as const).map((t) => (
                      <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold capitalize ${tab === t ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-50"}`}>
                        {t === "activity" ? "Activity" : `Accounts (${accounts.length})`}
                      </button>
                    ))}
                  </div>

                  {tab === "accounts" ? (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                            <tr>
                              {["Account", "Role", "Status", "Numbers", "Templates", "Campaigns", "Sheets", "Wallet", "Last login", "Created"].map((h) => (
                                <th key={h} className="whitespace-nowrap px-4 py-2.5 font-bold">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {accounts.map((a) => (
                              <tr key={a._id} onClick={() => { setUserFilter(a._id); setTab("activity"); }} className="cursor-pointer hover:bg-indigo-50/40" title="Show this account's activity">
                                <td className="whitespace-nowrap px-4 py-2.5 font-semibold">{a.name}</td>
                                <td className="px-4 py-2.5"><span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${ROLE_STYLE[a.role] || ""}`}>{a.role}</span></td>
                                <td className="px-4 py-2.5"><span className={`text-xs font-semibold capitalize ${a.accountStatus === "active" ? "text-emerald-600" : "text-red-600"}`}>{a.accountStatus}</span></td>
                                <td className="px-4 py-2.5">{a.numbers}{a.failedNumbers > 0 && <span className="ml-1 text-[10px] font-bold text-red-600">({a.failedNumbers} failed)</span>}</td>
                                <td className="px-4 py-2.5">{a.templates}</td>
                                <td className="px-4 py-2.5">{a.campaigns}</td>
                                <td className="px-4 py-2.5">{a.googleSheets ? <CheckCircle2 size={15} className="text-emerald-500" /> : <span className="text-slate-300">–</span>}</td>
                                <td className="whitespace-nowrap px-4 py-2.5">{a.balance === null ? <span className="text-[11px] text-slate-400">shared</span> : inr(a.balance)}</td>
                                <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{ago(a.lastLogin)}</td>
                                <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{a.createdAt ? new Date(a.createdAt).toLocaleDateString("en-IN") : "–"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                      {/* Filters */}
                      <div className="space-y-3 border-b border-slate-100 p-4">
                        <div className="flex flex-wrap gap-1.5">
                          {CATEGORIES.map((c) => {
                            const n = c.id === "all" ? counts.all : c.id === "failed" ? counts.failed : counts[c.id];
                            const on = category === c.id;
                            return (
                              <button
                                key={c.id}
                                onClick={() => setCategory(c.id)}
                                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  on ? (c.id === "failed" ? "border-red-300 bg-red-50 text-red-700" : "border-indigo-300 bg-indigo-50 text-indigo-700") : "border-slate-200 text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                <c.icon size={12} /> {c.label}
                                <span className={`rounded px-1 text-[10px] ${on ? "bg-white/70" : "bg-slate-100 text-slate-500"}`}>{n || 0}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative min-w-[200px] flex-1">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events…" className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-sm outline-none focus:border-indigo-400" />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Filter size={13} className="text-slate-400" />
                            <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)} className="max-w-[220px] rounded-lg border border-slate-200 px-2.5 py-2 text-sm">
                              <option value="all">All accounts</option>
                              {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} ({a.role})</option>)}
                            </select>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500">
                            <CalendarDays size={13} />
                            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" aria-label="From date" />
                            <span>to</span>
                            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" aria-label="To date" />
                          </div>
                          {(category !== "all" || userFilter !== "all" || q || from || to) && (
                            <button onClick={() => { setCategory("all"); setUserFilter("all"); setQ(""); setFrom(""); setTo(""); }} className="text-xs font-semibold text-slate-500 hover:text-slate-800">Clear</button>
                          )}
                          <button onClick={exportCsv} disabled={exporting || !events.length} className="ml-auto flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
                            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Export CSV
                          </button>
                        </div>
                      </div>

                      {/* Timeline */}
                      <div className="p-4">
                        {loadingReport && !events.length ? (
                          <div className="flex justify-center py-16"><Loader2 className="animate-spin text-indigo-500" /></div>
                        ) : !events.length ? (
                          <div className="py-16 text-center text-sm text-slate-500">
                            <Info className="mx-auto mb-2 text-slate-300" />
                            No activity matches these filters.
                          </div>
                        ) : (
                          <div className="space-y-6">
                            {grouped.map((g) => (
                              <div key={g.day}>
                                <p className="sticky top-0 z-[1] mb-2 bg-white/95 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 backdrop-blur">{g.day}</p>
                                <ol className="relative space-y-1.5 border-l border-slate-200 pl-5">
                                  {g.items.map((e) => {
                                    const Icon = CAT_ICON[e.category] || Info;
                                    const tone = e.status === "failed" ? "bg-red-50 text-red-600 ring-red-200" : e.status === "success" ? "bg-emerald-50 text-emerald-600 ring-emerald-200" : "bg-slate-50 text-slate-500 ring-slate-200";
                                    return (
                                      <li key={e.id} className={`relative rounded-xl px-3 py-2.5 ${e.status === "failed" ? "bg-red-50/40" : "hover:bg-slate-50"}`}>
                                        <span className={`absolute -left-[31px] top-3 flex h-5 w-5 items-center justify-center rounded-full ring-2 ${tone}`}>
                                          <Icon size={11} />
                                        </span>
                                        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                          <div className="min-w-0">
                                            <p className={`text-sm font-semibold ${e.status === "failed" ? "text-red-700" : "text-slate-800"}`}>
                                              {e.status === "failed" && <XCircle size={13} className="mr-1 inline -mt-0.5" />}
                                              {e.title}
                                            </p>
                                            {e.detail && <p className="mt-0.5 break-words text-xs text-slate-500">{e.detail}</p>}
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                              <button onClick={() => setUserFilter(e.userId)} className="font-semibold text-slate-700 hover:text-indigo-600 hover:underline">{e.userName}</button>
                                              <span className={`rounded-full border px-1.5 py-px text-[9px] font-bold ${ROLE_STYLE[e.role] || ""}`}>{e.role}</span>
                                              {e.actor && e.actor !== e.userName && <span>· by {e.actor}</span>}
                                            </div>
                                          </div>
                                          <span className="shrink-0 text-[11px] font-medium text-slate-400">{time(e.at)}</span>
                                        </div>
                                      </li>
                                    );
                                  })}
                                </ol>
                              </div>
                            ))}
                            {report?.pagination && page < report.pagination.totalPages && (
                              <div className="flex justify-center">
                                <button onClick={loadMore} disabled={loadingReport} className="flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
                                  {loadingReport && <Loader2 size={14} className="animate-spin" />} Load more ({report.pagination.total - events.length} left)
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

function Mini({ label, value, warn }: { label: string; value: string | number; warn?: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-1 py-1.5">
      <p className="text-sm font-extrabold">{value}</p>
      <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      {warn && <p className="text-[9px] font-bold text-red-600">{warn}</p>}
    </div>
  );
}

function Tile({ icon: Icon, label, value, tone }: { icon: any; label: string; value: string | number; tone: string }) {
  const tones: Record<string, string> = {
    indigo: "bg-indigo-50 text-indigo-600", sky: "bg-sky-50 text-sky-600", emerald: "bg-emerald-50 text-emerald-600",
    red: "bg-red-50 text-red-600", violet: "bg-violet-50 text-violet-600", amber: "bg-amber-50 text-amber-600", teal: "bg-teal-50 text-teal-600",
  };
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-3">
      <span className={`mb-1.5 flex h-7 w-7 items-center justify-center rounded-lg ${tones[tone]}`}><Icon size={14} /></span>
      <p className="truncate text-base font-extrabold">{value}</p>
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
    </div>
  );
}
