/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Campaign Management (AllChat admin): every user → their campaigns → one campaign's statistics editor.
 * Saved corrections update the campaign, its cost, the wallet and the transaction history.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search, Loader2, ChevronRight, ChevronLeft, Shield, CheckCircle2, XCircle,
  AlertTriangle, RotateCcw, History, Layers, ArrowRight, X, RefreshCw, ClipboardCheck,
} from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import Sidebar from "@/components/Sidebar";
import { BUCKETS, deriveMetrics, type Counts } from "@/lib/campaign-management/plan";

const BRAND = "#0CCB66";
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(Number(n) || 0);
const num = (n: number) => new Intl.NumberFormat("en-IN").format(Number(n) || 0);
const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const when = (d?: string) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

const LABEL: Record<string, string> = {
  sent: "Sent", delivered: "Delivered", read: "Read", replied: "Reply",
  failed: "Fail", invalid: "Invalid", pending: "Pend", duplicate: "Dupl",
};
const DESC: Record<string, string> = {
  sent: "Accepted by WhatsApp, no delivery receipt yet",
  delivered: "Delivered, not yet read",
  read: "Read, no reply",
  replied: "Replied (also delivered and read)",
  failed: "Failed messages",
  invalid: "Invalid recipient records",
  pending: "Not processed yet",
  duplicate: "Duplicate recipients (skipped)",
};
const DELIVERED_KEYS = ["sent", "delivered", "read", "replied"] as const;
const FAILED_KEYS = ["failed", "invalid", "pending", "duplicate"] as const;
const STATUS_STYLE: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  running: "bg-blue-50 text-blue-700 border-blue-200",
  scheduled: "bg-indigo-50 text-indigo-700 border-indigo-200",
  paused: "bg-amber-50 text-amber-700 border-amber-200",
  stopped: "bg-slate-100 text-slate-600 border-slate-200",
  failed: "bg-red-50 text-red-700 border-red-200",
  saved: "bg-slate-50 text-slate-500 border-slate-200",
};

/** Lists loaded before: shown at once when you come back, while the newest numbers are fetched. */
const seen = new Map<string, any>();

async function api(path: string, body?: any) {
  if (body && ["apply", "rollback", "bulk-reconcile"].includes(body.action)) seen.clear(); // numbers change
  const res = await fetch(`/api/admin/campaign-management${path}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" }
    : { cache: "no-store" });
  const d = await res.json().catch(() => ({ success: false, message: "Bad response" }));
  return { status: res.status, ...d };
}

/** Loads a list. Asks again a few times while the worker is still counting (`refreshing`). */
function useList(query: string, onDenied: (code: string) => void) {
  const [state, setState] = useState<{ query: string; data: any } | null>(null);
  const [loading, setLoading] = useState(true);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async (left: number) => {
      const d = await api(`?${query}`).catch(() => ({ success: false, status: 0 }) as any);
      if (!alive) return;
      setLoading(false);
      if (d.status === 403) return onDenied(d.code);
      if (!d.success) return;
      seen.set(query, d);
      setState({ query, data: d });
      if (d.refreshing && left > 0) timer = setTimeout(() => ask(left - 1), 3000);
    };
    timer = setTimeout(() => {
      setLoading(true);
      ask(5);
    }, 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, round, onDenied]);
  // Another page or filter: what was seen before, else the old list until the new one is here
  const data = state?.query === query ? state.data : seen.get(query) || state?.data || null;
  return { data, loading, reload: useCallback(() => setRound((r) => r + 1), []) };
}

type View = { name: "users" } | { name: "campaigns"; user: any } | { name: "campaign"; user: any; campaignId: string };

export default function CampaignManagementPage() {
  const [view, setView] = useState<View>({ name: "users" });
  const [denied, setDenied] = useState<string | null>(null);

  const onDenied = useCallback((code: string) => setDenied(code || "denied"), []);

  // Browser back/forward walks the drill-down without reloading
  const go = useCallback((v: View) => {
    setView(v);
    window.history.pushState({ cm: v }, "");
  }, []);
  useEffect(() => {
    window.history.replaceState({ cm: { name: "users" } }, "");
    const onPop = (e: PopStateEvent) => setView(e.state?.cm || { name: "users" });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (denied !== null) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Sidebar />
        <main className="md:ml-64 p-6 lg:p-10">
          <div className={`mx-auto max-w-lg p-8 text-center ${card}`}>
            <Shield className="mx-auto mb-3 text-slate-300" size={32} />
            <p className="font-semibold text-slate-900">
              {denied === "2fa" ? "Turn on two-factor authentication first" : denied === "relogin" ? "Please log in again" : "Campaign Management is only for the AllChat admin account."}
            </p>
            {denied === "2fa" && <p className="mt-1 text-sm text-slate-500">Set it up in Settings → Security, then come back.</p>}
            {denied === "relogin" && <p className="mt-1 text-sm text-slate-500">Admin logins last 12 hours. Log out and log in again.</p>}
            <Link href={denied === "2fa" ? "/settings#security" : "/dashboard"} className="mt-4 inline-block text-sm font-semibold hover:underline" style={{ color: BRAND }}>
              {denied === "2fa" ? "Open Settings" : "Back to dashboard"}
            </Link>
          </div>
        </main>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="md:ml-64 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-5">
          <AdminNav />
          <header className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-12px_rgba(15,23,42,.10)]">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_160px_at_100%_0%,rgba(16,185,129,0.10),transparent_70%)]" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400" />
            <div className="relative flex flex-col gap-4 p-5 sm:p-6">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25">
                  <ClipboardCheck size={22} />
                </div>
                <div className="min-w-0">
                  <p className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-600">Admin</p>
                  <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Campaign Management</h1>
                  <p className="mt-0.5 text-sm text-slate-500">Statistics, corrections and their billing for every AllChat user</p>
                </div>
              </div>

              <nav aria-label="Breadcrumb" className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-0.5 text-sm">
                <Crumb active={view.name === "users"} onClick={() => go({ name: "users" })}>All users</Crumb>
                {view.name !== "users" && (
                  <>
                    <ChevronRight size={14} className="shrink-0 text-slate-300" />
                    <Crumb active={view.name === "campaigns"} onClick={() => go({ name: "campaigns", user: view.user })}>{view.user.name}</Crumb>
                  </>
                )}
                {view.name === "campaign" && (
                  <>
                    <ChevronRight size={14} className="shrink-0 text-slate-300" />
                    <Crumb active>Statistics editor</Crumb>
                  </>
                )}
              </nav>
            </div>
          </header>

          {view.name === "users" && <UsersView onOpen={(u) => go({ name: "campaigns", user: u })} onDenied={onDenied} />}
          {view.name === "campaigns" && <CampaignsView user={view.user} onOpen={(id) => go({ name: "campaign", user: view.user, campaignId: id })} onDenied={onDenied} />}
          {view.name === "campaign" && <EditorView campaignId={view.campaignId} onDenied={onDenied} />}
        </div>
      </main>
    </div>
  );
}

// ═══════════════════════════ shared bits ═══════════════════════════
const card = "rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]";
const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20";
const btnPrimary = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-emerald-500/20 transition hover:from-emerald-600 hover:to-teal-600 disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";

function Crumb({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: React.ReactNode }) {
  const cls = `max-w-[220px] shrink-0 truncate rounded-full px-3 py-1 text-xs font-semibold transition ${active ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"}`;
  return onClick && !active ? <button onClick={onClick} className={cls}>{children}</button> : <span className={cls}>{children}</span>;
}

function Stat({ label, value, sub, tone = "slate" }: { label: string; value: any; sub?: string; tone?: string }) {
  const tones: Record<string, [string, string]> = {
    slate: ["text-slate-900", "bg-slate-300"],
    green: ["text-emerald-600", "bg-emerald-400"],
    red: ["text-red-600", "bg-red-400"],
    amber: ["text-amber-600", "bg-amber-400"],
    blue: ["text-blue-600", "bg-blue-400"],
  };
  const [text, bar] = tones[tone] || tones.slate;
  return (
    <div className={`relative min-w-0 overflow-hidden p-3 sm:p-4 ${card}`}>
      <span className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
      <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 truncate text-lg font-bold tabular-nums sm:text-xl ${text}`}>{value}</p>
      {sub && <p className="truncate text-[11px] text-slate-400">{sub}</p>}
    </div>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-2">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${btnGhost} px-3`} aria-label="Previous page"><ChevronLeft size={16} /><span className="hidden sm:inline">Previous</span></button>
      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">Page {page} of {pages}</span>
      <button disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${btnGhost} px-3`} aria-label="Next page"><span className="hidden sm:inline">Next</span><ChevronRight size={16} /></button>
    </div>
  );
}

function CombinedPanel({ data, onClose, title }: { data: any; onClose: () => void; title: string }) {
  const c = data.combined;
  const m = c.metrics;
  return (
    <div className="rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50/60 to-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold text-slate-900"><Layers size={16} style={{ color: BRAND }} /> {title}</h3>
        <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700" aria-label="Close"><X size={16} /></button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Total messages" value={num(m.total)} sub={`${c.campaigns} campaigns`} />
        <Stat label="Delivered" value={num(m.deliveredCum)} sub="incl. read + replied" tone="green" />
        <Stat label="Delivery rate" value={`${m.deliveryRate}%`} tone="green" />
        <Stat label="Read rate" value={`${m.readRate}%`} tone="blue" />
        <Stat label="Reply rate" value={`${m.replyRate}%`} tone="blue" />
        <Stat label="Failure rate" value={`${m.failureRate}%`} tone="red" />
        <Stat label="Combined cost" value={inr(c.cost)} tone="amber" />
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {BUCKETS.map((k) => (
          <div key={k} className="rounded-lg border border-slate-100 bg-white px-2 py-1.5 text-center">
            <p className="text-[10px] uppercase text-slate-400">{LABEL[k]}</p>
            <p className="text-sm font-semibold tabular-nums">{num(k === "pending" ? m.pending : c.counts[k])}</p>
          </div>
        ))}
      </div>
      {data.campaigns?.length > 1 && (
        <div className="mt-4 overflow-x-auto">
          <p className="mb-1 text-xs font-semibold text-slate-500">Compare campaigns</p>
          <table className="w-full min-w-[560px] text-xs">
            <thead className="text-left text-slate-400">
              <tr><th className="py-1 pr-2">Campaign</th><th className="pr-2 text-right">Total</th><th className="pr-2 text-right">Delivery</th><th className="pr-2 text-right">Read</th><th className="pr-2 text-right">Reply</th><th className="pr-2 text-right">Failure</th><th className="text-right">Cost</th></tr>
            </thead>
            <tbody>
              {[...data.campaigns].sort((a: any, b: any) => b.stats.metrics.deliveryRate - a.stats.metrics.deliveryRate).slice(0, 100).map((r: any) => (
                <tr key={r._id} className="border-t border-slate-100">
                  <td className="max-w-[220px] truncate py-1 pr-2 font-medium text-slate-700">{r.name}</td>
                  <td className="pr-2 text-right tabular-nums">{num(r.stats.metrics.total)}</td>
                  <td className="pr-2 text-right tabular-nums text-emerald-600">{r.stats.metrics.deliveryRate}%</td>
                  <td className="pr-2 text-right tabular-nums">{r.stats.metrics.readRate}%</td>
                  <td className="pr-2 text-right tabular-nums">{r.stats.metrics.replyRate}%</td>
                  <td className="pr-2 text-right tabular-nums text-red-600">{r.stats.metrics.failureRate}%</td>
                  <td className="text-right tabular-nums">{inr(r.stats.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-400">Each recipient is counted once, in its latest status. Rates are calculated from the combined counts, not averaged.</p>
    </div>
  );
}

// ═══════════════════════════ users ═══════════════════════════
function UsersView({ onOpen, onDenied }: { onOpen: (u: any) => void; onDenied: (c: string) => void }) {
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [filter, setFilter] = useState("with-campaigns");
  const [sort, setSort] = useState("spending");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Record<string, any>>({});
  const [combined, setCombined] = useState<any>(null);
  const [combining, setCombining] = useState(false);

  useEffect(() => { const t = setTimeout(() => { setQd(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const { data, loading } = useList(new URLSearchParams({ action: "users", q: qd, filter, sort, page: String(page), limit: "24" }).toString(), onDenied);

  const selCount = Object.keys(selected).length;
  const showCombined = async () => {
    setCombining(true);
    const d = await api("", { action: "combined", userIds: Object.keys(selected) });
    setCombining(false);
    if (d.success) setCombined(d);
    else alert(d.message);
  };

  return (
    <div className="space-y-4">
      <div className={`grid grid-cols-2 gap-2 p-3 sm:flex sm:flex-wrap sm:items-center ${card}`}>
        <div className="relative col-span-2 sm:min-w-[220px] sm:flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or account ID" className={`${field} pl-9`} />
        </div>
        <select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className={`${field} sm:w-auto`} aria-label="Filter users">
          <option value="all">All users</option>
          <option value="with-campaigns">With campaigns</option>
          <option value="no-campaigns">No campaigns</option>
          <option value="tenant">Tenants</option>
          <option value="subuser">Sub-users</option>
          <option value="suspended">Suspended</option>
        </select>
        <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className={`${field} sm:w-auto`} aria-label="Sort users">
          <option value="spending">Highest spending</option>
          <option value="spending-asc">Lowest spending</option>
          <option value="campaigns">Most campaigns</option>
          <option value="campaigns-asc">Fewest campaigns</option>
          <option value="balance">Highest balance</option>
          <option value="newest">Newest</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      {selCount > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm sm:flex-row sm:items-center">
          <span className="font-semibold text-emerald-800 sm:mr-auto">{selCount} user{selCount === 1 ? "" : "s"} selected</span>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button onClick={() => { setSelected({}); setCombined(null); }} className={btnGhost}>Clear</button>
            <button onClick={showCombined} disabled={combining} className={btnPrimary}>
              {combining ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />} {combining ? "Calculating…" : "Combined stats"}
            </button>
          </div>
        </div>
      )}
      {combined && <CombinedPanel data={combined} title={`Combined statistics: ${selCount} users`} onClose={() => setCombined(null)} />}

      {loading && !data ? (
        <div className="flex h-60 items-center justify-center"><Loader2 className="animate-spin text-slate-300" /></div>
      ) : (
        <>
          <p className="text-xs text-slate-500">{num(data?.total || 0)} users {loading && <Loader2 size={12} className="ml-1 inline animate-spin" />}</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {(data?.users || []).map((u: any) => (
              <div key={u._id} className={`group relative p-4 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md ${card} ${selected[u._id] ? "border-emerald-400 ring-2 ring-emerald-400/20" : ""}`}>
                <label className="absolute right-2 top-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={!!selected[u._id]}
                    onChange={(e) => setSelected((s) => { const n = { ...s }; if (e.target.checked) n[u._id] = u; else delete n[u._id]; return n; })}
                    className="h-4 w-4 accent-emerald-500"
                    aria-label={`Select ${u.name}`}
                  />
                </label>
                <button onClick={() => onOpen(u)} className="block w-full text-left">
                  <div className="flex items-center gap-3 pr-8">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-base font-bold text-white shadow-sm shadow-emerald-500/20">{(u.name || "?").slice(0, 1).toUpperCase()}</div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{u.name}</p>
                      <p className="truncate text-xs text-slate-500">{u.email || "no email"}</p>
                      <p className="truncate font-mono text-[10px] text-slate-400">ID {u.accountId} · {u.role}{u.accountStatus === "suspended" ? " · suspended" : ""}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="min-w-0 rounded-xl bg-slate-50 p-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">Wallet{u.sharedWallet ? " (shared)" : ""}</p><p className="truncate text-sm font-semibold tabular-nums">{inr(u.balance)}</p></div>
                    <div className="min-w-0 rounded-xl bg-slate-50 p-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">Campaigns</p><p className="text-sm font-semibold tabular-nums">{num(u.campaigns)}</p></div>
                    <div className="min-w-0 rounded-xl bg-slate-50 p-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">Spending</p><p className="truncate text-sm font-semibold tabular-nums">{inr(u.spend)}</p></div>
                    <div className="min-w-0 rounded-xl bg-slate-50 p-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">Sent</p><p className="text-sm font-semibold tabular-nums">{num(u.sent)}</p></div>
                    <div className="min-w-0 rounded-xl bg-slate-50 p-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">Delivered</p><p className="text-sm font-semibold tabular-nums text-emerald-600">{num(u.delivered)}</p></div>
                    <div className="min-w-0 rounded-xl bg-slate-50 p-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">Failed</p><p className="text-sm font-semibold tabular-nums text-red-600">{num(u.failed)}</p></div>
                  </div>
                  <p className="mt-3 flex items-center justify-end gap-1 text-xs font-semibold transition md:opacity-0 md:group-hover:opacity-100" style={{ color: BRAND }}>Open campaigns <ArrowRight size={12} /></p>
                </button>
              </div>
            ))}
          </div>
          {data?.users?.length === 0 && <Empty text="No users match." />}
          <Pager page={data?.page || 1} pages={data?.pages || 1} onPage={setPage} />
        </>
      )}
    </div>
  );
}

// ═══════════════════════════ campaigns ═══════════════════════════
function CampaignsView({ user, onOpen, onDenied }: { user: any; onOpen: (id: string) => void; onDenied: (c: string) => void }) {
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [combined, setCombined] = useState<any>(null);

  useEffect(() => { const t = setTimeout(() => { setQd(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, reload: load } = useList(new URLSearchParams({ action: "campaigns", userId: user._id, q: qd, status, from, to, page: String(page), limit: "24" }).toString(), onDenied);

  const ids = Object.keys(selected).filter((k) => selected[k]);
  const allOnPage = (data?.campaigns || []).map((c: any) => c._id);

  const showCombined = async () => {
    const d = await api("", { action: "combined", campaignIds: ids });
    if (d.success) setCombined(d); else alert(d.message);
  };

  return (
    <div className="space-y-4">
      <div className={`flex items-center gap-3 p-4 ${card}`}>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-base font-bold text-white">{(user.name || "?").slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold text-slate-900">{user.name}</p>
          <p className="truncate text-xs text-slate-500">{user.email} · ID {user.accountId}</p>
          <p className="text-xs text-slate-500 sm:hidden">Wallet {inr(user.balance)}</p>
        </div>
        <div className="hidden shrink-0 rounded-xl bg-emerald-50 px-3 py-2 text-right sm:block">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">Wallet</p>
          <p className="text-sm font-bold tabular-nums text-emerald-800">{inr(user.balance)}</p>
        </div>
      </div>

      <div className={`grid grid-cols-2 gap-2 p-3 sm:flex sm:flex-wrap sm:items-center ${card}`}>
        <div className="relative col-span-2 sm:min-w-[200px] sm:flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search campaign or template" className={`${field} pl-9`} />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={`${field} col-span-2 sm:w-auto`} aria-label="Status">
          {["all", "completed", "running", "scheduled", "paused", "stopped", "failed", "saved"].map((s) => <option key={s} value={s}>{s === "all" ? "All statuses" : s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:flex-row sm:items-center sm:gap-2">
          From
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={`${field} sm:w-auto`} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:flex-row sm:items-center sm:gap-2">
          To
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={`${field} sm:w-auto`} />
        </label>
      </div>

      <div className="flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:items-center">
        <button onClick={() => setSelected((s) => { const n = { ...s }; const all = allOnPage.every((id: string) => n[id]); allOnPage.forEach((id: string) => { n[id] = !all; }); return n; })} className={btnGhost}>
          <CheckCircle2 size={14} /> Select / unselect page
        </button>
        {ids.length > 0 && (
          <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-2 pl-3 sm:flex-1 sm:flex-row sm:items-center">
            <span className="font-semibold text-emerald-800 sm:mr-auto">{ids.length} selected</span>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button onClick={() => { setSelected({}); setCombined(null); }} className={btnGhost}>Clear</button>
              <button onClick={showCombined} className={btnPrimary}><Layers size={14} /> Combined stats</button>
            </div>
          </div>
        )}
      </div>

      {combined && <CombinedPanel data={combined} title={`Combined statistics: ${ids.length} campaigns`} onClose={() => setCombined(null)} />}

      {loading && !data ? (
        <div className="flex h-60 items-center justify-center"><Loader2 className="animate-spin text-slate-300" /></div>
      ) : (
        <>
          <p className="text-xs text-slate-500">{num(data?.total || 0)} campaigns</p>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {(data?.campaigns || []).map((c: any) => {
              const s = c.stats;
              const m = s.metrics;
              return (
                <div key={c._id} className={`group relative p-4 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md ${card} ${selected[c._id] ? "border-emerald-400 ring-2 ring-emerald-400/20" : ""}`}>
                  <label className="absolute right-2 top-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-50">
                    <input type="checkbox" checked={!!selected[c._id]} onChange={(e) => setSelected((x) => ({ ...x, [c._id]: e.target.checked }))} className="h-4 w-4 accent-emerald-500" aria-label={`Select ${c.name}`} />
                  </label>
                  <button onClick={() => onOpen(c._id)} className="block w-full text-left">
                    <div className="flex items-start justify-between gap-2 pr-8">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{c.name}</p>
                        <p className="truncate text-xs text-slate-500">{day(c.createdAt)} · {c.templateName}</p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_STYLE[c.status] || STATUS_STYLE.saved}`}>{c.status}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
                      <Mini label="Total" v={m.total} />
                      {BUCKETS.map((k) => <Mini key={k} label={LABEL[k]} v={k === "pending" ? m.pending : s.counts[k]} tone={k === "failed" || k === "invalid" ? "red" : DELIVERED_KEYS.includes(k as any) ? "green" : undefined} />)}
                      <Mini label="Rate" v={`${m.deliveryRate}%`} />
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, m.deliveryRate)}%`, background: BRAND }} />
                      </div>
                      <p className="ml-3 text-sm font-bold tabular-nums text-slate-900">{inr(s.cost)}</p>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
          {data?.campaigns?.length === 0 && <Empty text="No campaigns match." />}
          <Pager page={data?.page || 1} pages={data?.pages || 1} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function Mini({ label, v, tone }: { label: string; v: any; tone?: "green" | "red" }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-1 py-1.5">
      <p className="truncate text-[9px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`truncate text-xs font-semibold tabular-nums ${tone === "green" ? "text-emerald-600" : tone === "red" ? "text-red-600" : "text-slate-800"}`}>{typeof v === "number" ? num(v) : v}</p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center">
      <Search className="mb-2 text-slate-300" size={24} />
      <p className="text-sm text-slate-400">{text}</p>
    </div>
  );
}

// ═══════════════════════════ editor ═══════════════════════════
function EditorView({ campaignId, onDenied }: { campaignId: string; onDenied: (c: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [targets, setTargets] = useState<Counts | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const d = await api(`?action=campaign&id=${campaignId}`);
    setLoading(false);
    if (d.status === 403) return onDenied(d.code);
    if (!d.success) return setMsg({ tone: "err", text: d.message });
    setData(d);
    setTargets({ ...d.stats.counts });
  }, [campaignId, onDenied]);
  useEffect(() => { load(); }, [load]);

  const counts: Counts | null = data?.stats?.counts || null;
  const missing = data ? Math.max(0, data.stats.totalMessages - data.stats.docs) : 0;
  const changed = !!(counts && targets && BUCKETS.some((k) => counts[k] !== targets[k]));
  const sumBefore = counts ? BUCKETS.reduce((s, k) => s + counts[k], 0) : 0;
  const sumAfter = targets ? BUCKETS.reduce((s, k) => s + (Number(targets[k]) || 0), 0) : 0;
  const mBefore = useMemo(() => (counts ? deriveMetrics(counts, missing) : null), [counts, missing]);
  const mAfter = useMemo(() => (targets ? deriveMetrics(targets, missing) : null), [targets, missing]);

  // One click: check the change on the server, confirm, then save to the database.
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const pv = await api("", { action: "preview", campaignId, mode: "targets", targets });
      if (!pv.success) return setMsg({ tone: "err", text: pv.message });
      const p = pv.plan;
      if (p.errors.length) return setMsg({ tone: "err", text: p.errors[0] });
      if (!pv.canApply) return setMsg({ tone: "err", text: pv.warnings?.[0] || "Nothing to save." });
      const lines = BUCKETS.filter((k) => p.before[k] !== p.after[k]).map((k) => `${LABEL[k]}: ${num(p.before[k])} → ${num(p.after[k])}`);
      const money = p.delta > 0
        ? `Extra charge ${inr(p.delta)} from ${pv.payer.name}'s wallet (${inr(pv.payer.balance)} → ${inr(pv.payer.balance - p.delta)})`
        : p.delta < 0
          ? `Credit ${inr(-p.delta)} back to ${pv.payer.name}'s wallet (${inr(pv.payer.balance)} → ${inr(pv.payer.balance - p.delta)})`
          : "No change to the wallet";
      const ok = window.confirm(`Save these changes?\n\n${lines.join("\n")}\n\nCampaign cost: ${inr(p.costBefore)} → ${inr(p.costAfter)}\n${money}`);
      if (!ok) return;
      const d = await api("", {
        action: "apply", campaignId, mode: "targets", targets, reason: note, fingerprint: pv.fingerprint, idempotencyKey: newKey(), confirm: true,
      });
      if (!d.success) return setMsg({ tone: "err", text: d.message });
      setNote("");
      setMsg({ tone: "ok", text: `Saved. ${d.plan.delta ? `${d.plan.delta > 0 ? "Extra charge" : "Credit"} of ${inr(Math.abs(d.plan.delta))} added to the transaction history.` : "No billing change."} The new figures now show across AllChat.` });
      await load();
    } finally {
      setBusy(false);
    }
  };

  // The latest save that is still in effect (history is newest first). Undoing it again steps back one more.
  const lastChange = (data?.history || []).find((h: any) => h.status === "applied" && h.kind !== "rollback" && !h.rolledBackBy) || null;

  const undoLast = async () => {
    if (!lastChange) return;
    const lines = BUCKETS.filter((k) => lastChange.before?.[k] !== lastChange.after?.[k])
      .map((k) => `${LABEL[k]}: ${num(lastChange.after?.[k])} → ${num(lastChange.before?.[k])}`);
    const money = lastChange.delta > 0
      ? `${inr(lastChange.delta)} goes back to the wallet`
      : lastChange.delta < 0
        ? `${inr(-lastChange.delta)} is charged to the wallet again`
        : "No change to the wallet";
    const ok = window.confirm(`Undo the change saved on ${when(lastChange.createdAt)}?\n\n${lines.join("\n")}\n\nCampaign cost: ${inr(lastChange.costAfter)} → ${inr(lastChange.costBefore)}\n${money}`);
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      const d = await api("", { action: "rollback", adjustmentId: lastChange._id, reason: "Undo last change", idempotencyKey: newKey(), confirm: true });
      if (!d.success) return setMsg({ tone: "err", text: d.message });
      setMsg({ tone: "ok", text: `Undone. ${d.delta ? `${d.delta > 0 ? "Charge" : "Credit"} of ${inr(Math.abs(d.delta))} added to the transaction history.` : "No billing change."} The previous figures now show across AllChat.` });
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <div className="flex h-60 items-center justify-center"><Loader2 className="animate-spin text-slate-300" /></div>;
  if (!data) return <p className="text-sm text-red-600">{msg?.text || "Not found"}</p>;
  const c = data.campaign;

  return (
    <div className="space-y-4">
      <div className={`flex items-start justify-between gap-3 p-4 ${card}`}>
        <div className="min-w-0">
          <p className="break-words text-lg font-bold text-slate-900">{c.name}</p>
          <p className="break-words text-xs text-slate-500">{data.user?.name} · {c.templateName} ({c.templateCategory || "MARKETING"}) · created {day(c.createdAt)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[c.status] || STATUS_STYLE.saved}`}>{c.status}</span>
          <button onClick={load} className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-emerald-600" aria-label="Refresh"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
        </div>
      </div>

      {data.locked && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> This campaign is {c.status}. You can inspect it, but corrections are blocked until it stops sending.
        </div>
      )}
      {msg && (
        <div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${msg.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>
          {msg.tone === "ok" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />} <span className="min-w-0 break-words">{msg.text}</span>
        </div>
      )}

      {/* Calculated */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Total messages" value={num(mBefore!.total)} sub={changed ? `→ ${num(mAfter!.total)}` : undefined} />
        <Stat label="Delivery rate" value={`${mBefore!.deliveryRate}%`} sub={changed ? `→ ${mAfter!.deliveryRate}%` : `${num(mBefore!.deliveredCum)} of ${num(mBefore!.attempted)}`} tone="green" />
        <Stat label="Read rate" value={`${mBefore!.readRate}%`} sub={changed ? `→ ${mAfter!.readRate}%` : undefined} tone="blue" />
        <Stat label="Reply rate" value={`${mBefore!.replyRate}%`} sub={changed ? `→ ${mAfter!.replyRate}%` : undefined} tone="blue" />
        <Stat label="Failure rate" value={`${mBefore!.failureRate}%`} sub={changed ? `→ ${mAfter!.failureRate}%` : undefined} tone="red" />
        <Stat label="Campaign cost" value={inr(data.stats.cost)} sub="net of refunds" tone="amber" />
      </div>

      {/* Breakdown editors */}
      <div className="grid gap-4 lg:grid-cols-2">
        {[{ title: "Delivered Breakdown", keys: DELIVERED_KEYS, tone: "emerald" }, { title: "Failed Breakdown", keys: FAILED_KEYS, tone: "red" }].map((g) => (
          <div key={g.title} className={`overflow-hidden ${card}`}>
            <h3 className={`flex items-center gap-2 border-b px-4 py-3 font-semibold ${g.tone === "emerald" ? "border-emerald-100 bg-emerald-50/60 text-emerald-700" : "border-red-100 bg-red-50/60 text-red-700"}`}>
              {g.tone === "emerald" ? <CheckCircle2 size={16} /> : <XCircle size={16} />} {g.title}
            </h3>
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase text-slate-400">
                <tr><th className="px-4 pb-1 pt-3">Metric</th><th className="hidden pb-1 pt-3 md:table-cell">Description</th><th className="pb-1 pt-3 text-right">Current</th><th className="px-4 pb-1 pt-3 text-right">Corrected</th></tr>
              </thead>
              <tbody>
                {g.keys.map((k) => {
                  const diff = (Number(targets?.[k]) || 0) - (counts?.[k] || 0);
                  return (
                    <tr key={k} className="border-t border-slate-100">
                      <td className="px-4 py-2.5 align-middle">
                        <p className="font-semibold text-slate-800">{LABEL[k]}</p>
                        <p className="text-[11px] leading-tight text-slate-400 md:hidden">{DESC[k]}</p>
                      </td>
                      <td className="hidden py-2.5 pr-2 text-xs text-slate-500 md:table-cell">{DESC[k]}</td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600">{num(counts?.[k] || 0)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex flex-col items-end gap-0.5 sm:flex-row sm:items-center sm:justify-end sm:gap-1.5">
                          {diff !== 0 && <span className={`text-[11px] tabular-nums ${diff > 0 ? "text-emerald-600" : "text-red-600"}`}>{diff > 0 ? "+" : ""}{diff}</span>}
                          <input
                            type="number" min={0} step={1} disabled={data.locked}
                            value={targets?.[k] ?? 0}
                            onChange={(e) => setTargets((t) => ({ ...(t as Counts), [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))}
                            className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-right tabular-nums outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 disabled:bg-slate-50 sm:w-24"
                            aria-label={`Corrected ${LABEL[k]}`}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">
        Each recipient sits in exactly one status: Reply counts are also delivered and read; Read counts are also delivered. So the cumulative delivered figure is Delivered + Read + Reply ({num(mBefore!.deliveredCum)}).
        {missing > 0 && ` ${num(missing)} more recipients have no record yet and are counted as pending; they can't be corrected.`}
      </p>

      {/* Save */}
      <div className={`sticky bottom-3 z-10 flex flex-col gap-3 p-4 shadow-lg sm:flex-row sm:flex-wrap sm:items-center ${card}`}>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional), e.g. Corrected after Meta report" className={`${field} sm:min-w-[220px] sm:flex-1`} />
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          {changed && <button onClick={() => setTargets({ ...counts! })} className={`${btnGhost} col-span-2 sm:col-span-1`}>Reset</button>}
          <button
            disabled={!lastChange || busy || data.locked}
            onClick={undoLast}
            title={lastChange ? `Undo the change saved on ${when(lastChange.createdAt)}` : "No saved change to undo"}
            className={btnGhost}
          >
            <RotateCcw size={14} /> Undo<span className="hidden lg:inline"> last change</span>
          </button>
          <button disabled={!changed || busy || data.locked || sumAfter !== sumBefore} onClick={save} className={`${btnPrimary} px-6`}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} {busy ? "Saving…" : "Save"}
          </button>
        </div>
        {changed && sumAfter !== sumBefore && <p className="w-full text-xs text-red-600">The eight numbers must add up to {num(sumBefore)} (now {num(sumAfter)}). Lower one number by as much as you raise another.</p>}
      </div>

      <HistoryPanel history={data.history || []} onChanged={async (text) => { setMsg({ tone: "ok", text }); await load(); }} />
    </div>
  );
}

function HistoryPanel({ history, onChanged }: { history: any[]; onChanged: (text: string) => void }) {
  const [rb, setRb] = useState<any>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [key, setKey] = useState("");

  const doRollback = async () => {
    setBusy(true);
    setErr("");
    const d = await api("", { action: "rollback", adjustmentId: rb._id, reason, idempotencyKey: key, confirm: true });
    setBusy(false);
    if (!d.success) return setErr(d.message);
    setRb(null);
    setReason("");
    onChanged(`Rolled back${d.delta ? `: ${d.delta > 0 ? "charge" : "credit"} ${inr(Math.abs(d.delta))} recorded` : ""}.`);
  };

  return (
    <div className={`p-4 ${card}`}>
      <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-900"><History size={16} className="text-slate-400" /> Adjustment history</h3>
      {history.length === 0 ? <p className="text-sm text-slate-400">No corrections yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead className="text-left text-slate-400"><tr><th className="py-1">When</th><th>Admin</th><th>Type</th><th>Reason</th><th className="text-right">Original</th><th className="text-right">Adjustment</th><th className="text-right">Revised</th><th>Status</th><th /></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h._id} className="border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap py-1.5 pr-2">{when(h.createdAt)}</td>
                  <td className="pr-2">{h.adminName}</td>
                  <td className="pr-2">{h.kind === "reconcile" ? "Receipts" : h.kind === "targets" ? "Counts" : "Rollback"}</td>
                  <td className="max-w-[260px] pr-2 text-slate-600">{h.reason}{h.reconciliationRef ? ` (ref: ${h.reconciliationRef})` : ""}{h.error ? <span className="block text-red-600">{h.error}</span> : null}</td>
                  <td className="text-right tabular-nums">{inr(h.costBefore)}</td>
                  <td className={`text-right tabular-nums ${h.delta > 0 ? "text-red-600" : h.delta < 0 ? "text-emerald-600" : ""}`}>{h.delta ? `${h.delta > 0 ? "+" : "−"}${inr(Math.abs(h.delta))}` : "—"}</td>
                  <td className="text-right tabular-nums">{inr(h.costAfter)}</td>
                  <td className="pl-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${h.status === "applied" ? "bg-emerald-50 text-emerald-700" : h.status === "rolled_back" ? "bg-slate-100 text-slate-600" : h.status === "failed" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{h.status.replace("_", " ")}</span></td>
                  <td className="pl-2 text-right">
                    {h.status === "applied" && h.kind !== "rollback" && !h.rolledBackBy && (
                      <button onClick={() => { setRb(h); setKey(newKey()); setErr(""); }} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-red-600"><RotateCcw size={12} /> Roll back</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rb && (
        <div className="mt-3 space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-sm font-semibold text-red-800">Roll back the correction from {when(rb.createdAt)}?</p>
          <p className="text-xs text-red-700">Its {rb.delta ? `${rb.delta > 0 ? "charge" : "credit"} of ${inr(Math.abs(rb.delta))} is reversed as a new transaction and ` : ""}every changed record returns to its backed-up value. It fails safely if those records changed since.</p>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Note (optional)" rows={2} className="w-full rounded-lg border border-red-200 bg-white p-2 text-sm" />
          {err && <p className="text-sm text-red-700">{err}</p>}
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button onClick={() => setRb(null)} className={btnGhost}>Cancel</button>
            <button disabled={busy} onClick={doRollback} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50">{busy ? "Rolling back…" : "Confirm rollback"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
