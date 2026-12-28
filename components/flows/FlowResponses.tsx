"use client";
/** What customers answered in the Flows, like the Form Responses page (app/api/flows?answers=all). */
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ClipboardCheck, Download, PanelsTopLeft, RefreshCw, Search, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import MessageContactButton from "@/components/MessageContactButton";
import { call } from "@/components/chat/ChatTools";
import { downloadAnswers, when, type AnswerRow } from "@/components/flows/answers-file";
import { AreaChart, BarList, bucketByDay, ChartCard, StatCard } from "@/components/ui/Charts";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import Shell, { card, field } from "@/components/ui/Shell";

type Row = AnswerRow & { flowId: string };
type Flow = { id: string; name: string };
const PART = 100;

export default function FlowResponses() {
  const [flows, setFlows] = useState<Flow[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [flowId, setFlowId] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState("");
  const [shown, setShown] = useState(PART);

  const load = useCallback(async () => {
    setError("");
    // The answers are ours, the names come from Meta: without Meta the answers still show
    const [a, f] = await Promise.allSettled([call<{ success: boolean; answers: Row[] }>("/api/flows?answers=all"), call<{ success: boolean; flows: Flow[] }>("/api/flows")]);
    if (a.status === "fulfilled") setRows(a.value.answers);
    else { setRows([]); setError((a.reason as Error).message); }
    if (f.status === "fulfilled") setFlows(f.value.flows);
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const nameOf = useCallback((id: string) => flows.find((f) => f.id === id)?.name || `Flow ${id}`, [flows]);
  const all = useMemo(() => rows || [], [rows]);
  // Also flows that Meta does not list any more, when they have answers
  const choices = useMemo(() => [...new Set([...all.map((r) => r.flowId), ...flows.map((f) => f.id)])].map((id) => ({ id, name: nameOf(id), n: all.filter((r) => r.flowId === id).length })).sort((a, b) => b.n - a.n), [all, flows, nameOf]);
  const ofFlow = useMemo(() => (flowId ? all.filter((r) => r.flowId === flowId) : all), [all, flowId]);
  const q = search.trim().toLowerCase();
  const list = q ? ofFlow.filter((r) => r.phone.includes(q.replace(/\D/g, "") || "-") || r.answers.some((a) => a.a.toLowerCase().includes(q))) : ofFlow;
  const open = list.find((r) => r.id === openId) || list[0];
  const today = new Date().setHours(0, 0, 0, 0), week = today - 6 * 86400_000;
  const since = (t: number) => ofFlow.filter((r) => +new Date(r.at) >= t).length;
  const daily = bucketByDay(ofFlow, (r) => r.at, 30);
  const pick = (id: string) => { setFlowId(id); setOpenId(""); setShown(PART); };

  return (
    <Shell>
      <PageHeader icon={ClipboardCheck} title="Flow Responses" description="What your customers answered in your flows" actions={<>
        <button type="button" onClick={() => { setRows(null); load(); }} className={headerBtn.secondary}><RefreshCw size={16} /> Refresh</button>
        {!!list.length && <button type="button" onClick={() => downloadAnswers(flowId ? nameOf(flowId) : "all-flows", list, flowId ? undefined : (r) => nameOf((r as Row).flowId))} className={headerBtn.primary}><Download size={16} /> Download</button>}
      </>} />
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!rows ? (
        <div role="status" aria-label="Loading the answers" className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="ac-skeleton h-24 rounded-2xl" />)}</div>
          <div className="ac-skeleton h-72 rounded-2xl" />
        </div>
      ) : !all.length ? !error && (
        <div className={`${card} py-14 text-center`}>
          <PanelsTopLeft className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 font-semibold text-slate-900">No answers yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">Publish a flow, put it in a template and send it. When a customer finishes the flow, the answers come here.</p>
          <Link href="/dashboard/flows" className={`${headerBtn.primary} mt-5`}>Go to Flows</Link>
        </div>
      ) : <>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Answers" value={ofFlow.length} icon={ClipboardCheck} tone="emerald" />
          <StatCard label="Customers" value={new Set(ofFlow.map((r) => r.phone)).size} icon={Users} tone="sky" />
          <StatCard label="Last 7 days" value={since(week)} icon={TrendingUp} tone="violet" />
          <StatCard label="Today" value={since(today)} icon={CalendarDays} tone="amber" />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard className="lg:col-span-2" title="Answers per day" subtitle={`${flowId ? nameOf(flowId) : "All flows"}, last 30 days`}><AreaChart labels={daily.labels} series={[{ name: "Answers", data: daily.values, color: "#10b981" }]} /></ChartCard>
          <ChartCard title="Flows with most answers"><BarList items={choices.filter((c) => c.n).slice(0, 6).map((c) => ({ name: c.name, value: c.n }))} /></ChartCard>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <select aria-label="Flow" value={flowId} onChange={(e) => pick(e.target.value)} className={`${field} sm:max-w-xs`}>
            <option value="">All flows ({all.length})</option>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.n})</option>)}
          </select>
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input aria-label="Search" value={search} onChange={(e) => { setSearch(e.target.value); setShown(PART); }} placeholder="Search a phone number or an answer" className={`${field} !pl-10`} />
          </label>
        </div>
        {!open ? <p className={`${card} py-10 text-center text-sm text-slate-600`}>Nothing found.</p> : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className={`${card} !p-0`}>
              <ul className="max-h-[32rem] divide-y divide-slate-100 overflow-y-auto">
                {list.slice(0, shown).map((r) => (
                  <li key={r.id}>
                    <button type="button" aria-pressed={r.id === open.id} onClick={() => setOpenId(r.id)} className={`block w-full px-4 py-3 text-left ${r.id === open.id ? "bg-emerald-50" : "hover:bg-slate-50"}`}>
                      <span className="flex items-baseline justify-between gap-3"><span className="font-semibold text-slate-900">+{r.phone}</span><span className="shrink-0 text-xs text-slate-600">{when(r.at)}</span></span>
                      <span className="mt-0.5 block truncate text-sm text-slate-600">{flowId ? r.answers[0]?.a : nameOf(r.flowId)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {list.length > shown && <button type="button" onClick={() => setShown(shown + PART)} className="w-full border-t border-slate-100 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">Show more ({list.length - shown})</button>}
            </div>
            <div className={`${card} lg:sticky lg:top-24`}>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0"><h2 className="text-lg font-bold text-slate-900">+{open.phone}</h2><p className="text-sm text-slate-600">{nameOf(open.flowId)}, {when(open.at)}</p></div>
                <MessageContactButton phone={open.phone} />
              </div>
              <dl className="divide-y divide-slate-100">
                {open.answers.map((a, i) => <div key={i} className="py-3"><dt className="text-sm text-slate-600">{a.q}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words font-medium text-slate-900">{a.a || "No answer"}</dd></div>)}
              </dl>
            </div>
          </div>
        )}
      </>}
    </Shell>
  );
}
