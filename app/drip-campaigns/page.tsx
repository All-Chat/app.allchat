/* eslint-disable react-hooks/purity */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/* ============================================================================
   DRIP CAMPAIGNS — list, progress, and controls
   ============================================================================ */

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import Sidebar from "@/components/Sidebar";
import PageLoader from "@/components/ui/PageLoader";
import {
  Droplets, Plus, Pause, Play, Square, Trash2, Loader2, ChevronDown, ChevronUp, Clock,
  LayoutTemplate, MessageSquare, AlertTriangle, RefreshCw, Users, BarChart3, Copy, Reply, Sheet, ExternalLink, Pencil,
} from "lucide-react";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-violet-50 border-violet-200 text-violet-700",
  scheduled: "bg-indigo-50 border-indigo-200 text-indigo-700",
  active: "bg-emerald-50 border-emerald-200 text-emerald-700",
  paused: "bg-amber-50 border-amber-200 text-amber-700",
  stopped: "bg-slate-100 border-slate-200 text-slate-600",
  completed: "bg-sky-50 border-sky-200 text-sky-700",
};

const fmtDate = (d: any) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
const waitText = (s: any, i: number) => {
  const after = i === 0 ? "after start" : "after previous";
  const at = s.delayUnit === "days" && s.sendTime ? ` at ${s.sendTime}` : "";
  return s.delayValue ? `${s.delayValue} ${s.delayUnit} ${after}${at}` : `Immediately${at ? ` (${at.trim()})` : ""}`;
};

function Detail({ id }: { id: string }) {
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [openRow, setOpenRow] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/drip-campaigns/${id}?page=${page}${filter ? `&status=${filter}` : ""}`)
      .then((r) => r.json()).then((d) => d.success && setData(d)).catch(() => {});
  }, [id, filter, page]);

  if (!data) return <div className="p-6 flex justify-center"><Loader2 className="animate-spin text-emerald-600" /></div>;
  const { campaign, enrollments, totalPages } = data;

  return (
    <div className="border-t border-slate-100 bg-slate-50/60 p-4 sm:p-5 space-y-5">
      {/* Steps */}
      <div>
        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Steps</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-2 pr-3">#</th><th className="pr-3">Message</th><th className="pr-3">When</th>
                <th className="pr-3 text-right">Sent</th><th className="pr-3 text-right">Failed</th><th className="text-right">Skipped</th>
              </tr>
            </thead>
            <tbody>
              {campaign.steps.map((s: any, i: number) => (
                <tr key={s.id} className="border-t border-slate-200">
                  <td className="py-2 pr-3 font-bold text-slate-400">{i + 1}</td>
                  <td className="pr-3">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                      {s.type === "template" ? <LayoutTemplate size={13} className="text-emerald-600" /> : <MessageSquare size={13} className="text-sky-600" />}
                      {s.type === "template" ? s.templateName : (s.text.length > 40 ? s.text.slice(0, 40) + "…" : s.text)}
                    </span>
                  </td>
                  <td className="pr-3 text-slate-500">{waitText(s, i)}</td>
                  <td className="pr-3 text-right font-semibold text-emerald-700">{s.sentCount || 0}</td>
                  <td className="pr-3 text-right font-semibold text-red-600">{s.failedCount || 0}</td>
                  <td className="text-right font-semibold text-slate-500">{s.skippedCount || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contacts */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Contacts</h4>
          <div className="flex gap-1 bg-white border border-slate-200 p-1 rounded-lg">
            {[["", "All"], ["active", "In progress"], ["completed", "Finished"], ["stopped", "Stopped"]].map(([v, l]) => (
              <button key={v} onClick={() => { setFilter(v); setPage(1); }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold ${filter === v ? "bg-emerald-500 text-white" : "text-slate-500 hover:bg-slate-50"}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                <th className="py-2 px-3">Contact</th><th className="px-3">Progress</th><th className="px-3">Next message</th><th className="px-3">Last result</th><th className="px-3">Replies</th>
              </tr>
            </thead>
            <tbody>
              {enrollments.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-400">No contacts here.</td></tr>}
              {enrollments.map((e: any) => {
                const last = e.history?.[e.history.length - 1];
                const stepReplies: any[][] = e.stepReplies || [];
                const replyCount = stepReplies.reduce((a, l) => a + (l?.length || 0), 0);
                const rowOpen = openRow === e._id;
                return (
                  <Fragment key={e._id}>
                  <tr className="border-t border-slate-100">
                    <td className="py-2 px-3"><div className="font-medium text-slate-800">{e.name || "—"}</div><div className="text-xs text-slate-400">+{e.phone}</div></td>
                    <td className="px-3 text-slate-600">{Math.min(e.currentStep, campaign.steps.length)}/{campaign.steps.length}</td>
                    <td className="px-3 text-slate-600">
                      {e.status === "active" ? fmtDate(e.nextRunAt) : <span className="capitalize">{e.status}{e.stopReason ? ` (${e.stopReason.replace(/_/g, " ")})` : ""}</span>}
                    </td>
                    <td className="px-3">
                      {last ? (
                        <span title={last.error || ""} className={`text-xs font-semibold ${last.status === "sent" ? "text-emerald-700" : last.status === "failed" ? "text-red-600" : "text-slate-500"}`}>
                          Step {last.stepIndex + 1}: {last.status}{last.error ? ` — ${last.error.slice(0, 50)}` : ""}
                        </span>
                      ) : e.lastError ? <span className="text-xs text-amber-700">{e.lastError}</span> : <span className="text-xs text-slate-400">—</span>}
                    </td>
                    <td className="px-3">
                      {replyCount > 0 ? (
                        <button onClick={() => setOpenRow(rowOpen ? null : e._id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold hover:bg-amber-100">
                          <Reply size={12} /> {replyCount} {rowOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      ) : <span className="text-xs text-slate-400">0</span>}
                    </td>
                  </tr>
                  {rowOpen && (
                    <tr className="bg-amber-50/40">
                      <td colSpan={5} className="px-3 py-3">
                        <div className="grid sm:grid-cols-2 gap-3">
                          {campaign.steps.map((_: any, i: number) => {
                            const list = stepReplies[i] || [];
                            if (!list.length) return null;
                            return (
                              <div key={i} className="bg-white border border-amber-200 rounded-xl p-3">
                                <p className="text-xs font-bold text-slate-700 mb-2">Replies after step {i + 1} {list.length >= 5 && <span className="font-normal text-slate-400">(first 5)</span>}</p>
                                <ol className="space-y-1.5">
                                  {list.map((r: any, k: number) => (
                                    <li key={k} className="text-sm">
                                      <span className="inline-block bg-[#e7f7e1] rounded-lg px-2.5 py-1 text-slate-800 whitespace-pre-wrap break-words max-w-full">{r.text}</span>
                                      <span className="block text-[10px] text-slate-400 mt-0.5">{fmtDate(r.at)}</span>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            );
                          })}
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
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-3 text-xs">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40">Prev</button>
            <span className="text-slate-500">Page {page} of {totalPages}</span>
            <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40">Next</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DripCampaignsPage() {
  const { status } = useSession();
  const [campaigns, setCampaigns] = useState<any[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [startFor, setStartFor] = useState<any>(null); // draft being started
  const [startMode, setStartMode] = useState<"now" | "later">("now");
  const [startAt, setStartAt] = useState("");

  const sheetAction = async (id: string, body: any) => {
    setBusy(id);
    try {
      const d = await fetch(`/api/drip-campaigns/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Failed");
      const withTags = !!campaigns?.find((x) => x._id === id)?.includeTags?.length;
      if (body.action === "sync") toast.success(d.added ? `${d.added} new contact${d.added > 1 ? "s" : ""} added from the sheet${withTags ? " and tags" : ""}` : `No new contacts in the sheet${withTags ? " or tags" : ""}`);
      else toast.success(body.autoSync ? "Auto-fetch turned on" : "Auto-fetch turned off");
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const startDraft = async () => {
    if (!startFor) return;
    if (startMode === "later" && (!startAt || new Date(startAt).getTime() < Date.now())) {
      toast.error("Choose a start time in the future");
      return;
    }
    setBusy(startFor._id);
    try {
      const res = await fetch(`/api/drip-campaigns/${startFor._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", startAt: startMode === "later" ? new Date(startAt).toISOString() : null }),
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.message || "Couldn't start");
      toast.success(startMode === "later" ? `Scheduled for ${fmtDate(d.startAt)}` : "Started — first messages go out within a minute");
      setStartFor(null);
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const load = async () => {
    try {
      const res = await fetch("/api/drip-campaigns");
      if (res.status === 401) { window.location.href = "/"; return; }
      const d = await res.json();
      setCampaigns(d.campaigns || []);
    } catch {
      toast.error("Couldn't load drip campaigns");
      setCampaigns([]);
    }
  };

  useEffect(() => {
    if (status === "authenticated") load();
    else if (status === "unauthenticated") window.location.href = "/";
  }, [status]);

  const act = async (id: string, action: "pause" | "resume" | "stop" | "delete") => {
    setBusy(id);
    try {
      const res = action === "delete"
        ? await fetch(`/api/drip-campaigns/${id}`, { method: "DELETE" })
        : await fetch(`/api/drip-campaigns/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const d = await res.json();
      if (!d.success) throw new Error(d.message || "Failed");
      toast.success({ pause: "Paused", resume: "Resumed", stop: "Stopped", delete: "Deleted" }[action]);
      if (action === "delete" && open === id) setOpen(null);
      setConfirmDelete(null);
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (status === "loading" || campaigns === null) {
    return <PageLoader />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <ToastContainer position="top-right" autoClose={3000} />
      <Sidebar />
      <main className="md:ml-64 p-4 sm:p-6 lg:p-10">
        <div className="max-w-6xl mx-auto space-y-6">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Droplets className="text-emerald-600" /> Drip Campaigns</h1>
              <p className="text-sm text-slate-500 mt-1">Automated message sequences, sent to each contact over time.</p>
            </div>
            <div className="flex gap-2">
              <button onClick={load} className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" title="Refresh"><RefreshCw size={16} /></button>
              <Link href="/drip-campaigns/create" className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 flex items-center gap-2">
                <Plus size={16} /> Create Drip Campaign
              </Link>
            </div>
          </header>

          {campaigns.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center bg-white rounded-2xl border border-slate-200">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-500 mb-4"><Droplets size={26} /></div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">No drip campaigns yet</h3>
              <p className="text-sm text-slate-500 max-w-sm mb-5">Create a sequence of messages that goes out automatically — for example a welcome today, an offer in 2 days and a reminder in a week.</p>
              <Link href="/drip-campaigns/create" className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 flex items-center gap-2"><Plus size={16} /> Create your first</Link>
            </div>
          )}

          <div className="space-y-3">
            {campaigns.map((c) => {
              const counts = c.enrollmentCounts || {};
              const total = c.totalContacts || 0;
              const finished = (counts.completed || 0) + (counts.stopped || 0);
              const pct = total ? Math.round((finished / total) * 100) : 0;
              const sent = c.steps.reduce((a: number, s: any) => a + (s.sentCount || 0), 0);
              const failed = c.steps.reduce((a: number, s: any) => a + (s.failedCount || 0), 0);
              const isOpen = open === c._id;
              const isScheduled = c.status === "active" && new Date(c.startAt).getTime() > Date.now();
              const shownStatus = isScheduled ? "scheduled" : c.status;

              return (
                <div key={c._id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4">
                    <button onClick={() => setOpen(isOpen ? null : c._id)} className="flex-1 min-w-0 text-left">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-slate-900 truncate">{c.name}</h3>
                        <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold uppercase ${STATUS_STYLE[shownStatus] || ""}`}>{shownStatus}</span>
                        {isOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-500">
                        <span className="flex items-center gap-1"><Users size={12} /> {total.toLocaleString()} contacts</span>
                        <span>{c.steps.length} step{c.steps.length !== 1 ? "s" : ""}</span>
                        <span className="flex items-center gap-1"><Clock size={12} />
                          {c.status === "draft" ? `Saved ${fmtDate(c.createdAt)} · not started` : isScheduled ? `Starts ${fmtDate(c.startAt)}` : `Started ${fmtDate(c.startAt)}`}
                        </span>
                        <span className="text-emerald-700 font-semibold">{sent.toLocaleString()} sent</span>
                        {failed > 0 && <span className="text-red-600 font-semibold">{failed.toLocaleString()} failed</span>}
                        {c.senderName && <span>From {c.senderName}</span>}
                      </div>
                      {c.lastError && c.status === "active" && (
                        <p className="mt-2 text-xs text-amber-700 flex items-center gap-1"><AlertTriangle size={12} /> {c.lastError}</p>
                      )}
                    </button>

                    <div className="lg:w-48">
                      <div className="flex justify-between text-[11px] text-slate-500 mb-1"><span>{finished.toLocaleString()} finished</span><span>{pct}%</span></div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} /></div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
                      {busy === c._id ? <Loader2 size={18} className="animate-spin text-slate-400" /> : confirmDelete === c._id ? (
                        <>
                          <button onClick={() => act(c._id, "delete")} className="px-2.5 py-1.5 rounded-lg bg-red-500 text-white text-xs font-semibold">Delete</button>
                          <button onClick={() => setConfirmDelete(null)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">Cancel</button>
                        </>
                      ) : (
                        <>
                          {c.status === "draft" && (
                            <button onClick={() => { setStartFor(c); setStartMode("now"); setStartAt(""); }}
                              className="px-3 h-9 rounded-xl bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-600">
                              <Play size={14} /> Start
                            </button>
                          )}
                          {c.status === "active" && <button onClick={() => act(c._id, "pause")} title="Pause (then you can edit it)" className="w-9 h-9 rounded-xl flex items-center justify-center text-amber-600 hover:bg-amber-50"><Pause size={16} /></button>}
                          {["paused", "stopped"].includes(c.status) && <button onClick={() => act(c._id, "resume")} title={c.status === "stopped" ? "Resume (restart stopped contacts from their next step)" : "Resume"} className="w-9 h-9 rounded-xl flex items-center justify-center text-emerald-600 hover:bg-emerald-50"><Play size={16} /></button>}
                          {["draft", "paused", "stopped"].includes(c.status) && (
                            <Link href={`/drip-campaigns/create?edit=${c._id}`} title="Edit" className="w-9 h-9 rounded-xl flex items-center justify-center text-violet-600 hover:bg-violet-50"><Pencil size={15} /></Link>
                          )}
                          {["active", "paused"].includes(c.status) && <button onClick={() => act(c._id, "stop")} title="Stop for everyone" className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"><Square size={15} /></button>}
                          <Link href={`/drip-campaigns/reports?id=${c._id}`} title="Report" className="w-9 h-9 rounded-xl flex items-center justify-center text-sky-600 hover:bg-sky-50"><BarChart3 size={15} /></Link>
                          <Link href={`/drip-campaigns/create?from=${c._id}`} title="Duplicate" className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"><Copy size={15} /></Link>
                          <button onClick={() => setConfirmDelete(c._id)} title="Delete" className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50"><Trash2 size={15} /></button>
                        </>
                      )}
                    </div>
                  </div>
                  {c.sheetSource?.url && (
                    <div className="px-4 sm:px-5 py-2.5 border-t border-slate-100 bg-sky-50/50 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-sky-900">
                      <a href={c.sheetSource.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 font-semibold hover:underline">
                        <Sheet size={13} className="text-emerald-600" /> Google Sheet <ExternalLink size={10} />
                      </a>
                      <span>
                        {c.sheetSource.autoSync ? `Auto-fetch every ${c.sheetSource.intervalValue} ${c.sheetSource.intervalUnit}` : "Auto-fetch off"}
                        {c.sheetSource.lastSyncedAt && ` · last fetched ${fmtDate(c.sheetSource.lastSyncedAt)}`}
                      </span>
                      {c.sheetSource.lastSyncStatus && (
                        <span className={c.sheetSource.lastSyncStatus.startsWith("Error") ? "text-red-600 font-semibold" : "text-sky-700/70"}>{c.sheetSource.lastSyncStatus}</span>
                      )}
                      <div className="flex items-center gap-1.5 sm:ml-auto">
                        <button onClick={() => sheetAction(c._id, { action: "sync" })} disabled={busy === c._id}
                          className="px-2.5 py-1 rounded-lg bg-white border border-sky-200 font-semibold hover:bg-sky-100 flex items-center gap-1 disabled:opacity-50">
                          <RefreshCw size={11} /> Fetch now
                        </button>
                        <button onClick={() => sheetAction(c._id, { action: "autoSync", autoSync: !c.sheetSource.autoSync })} disabled={busy === c._id}
                          className="px-2.5 py-1 rounded-lg bg-white border border-sky-200 font-semibold hover:bg-sky-100 disabled:opacity-50">
                          {c.sheetSource.autoSync ? "Turn auto-fetch off" : "Turn auto-fetch on"}
                        </button>
                      </div>
                    </div>
                  )}
                  {isOpen && <Detail id={c._id} />}
                </div>
              );
            })}
          </div>

          {/* Start draft dialog */}
          {startFor && (
            <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => busy || setStartFor(null)}>
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Start “{startFor.name}”</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    {startFor.totalContacts.toLocaleString()} contacts · {startFor.steps.length} step{startFor.steps.length !== 1 ? "s" : ""}. Messages are charged as they are sent.
                  </p>
                </div>
                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                  {(["now", "later"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setStartMode(m)}
                      className={`flex-1 px-4 py-2 rounded-lg text-sm font-semibold ${startMode === m ? "bg-white shadow-sm text-emerald-700" : "text-slate-500"}`}>
                      {m === "now" ? "Start now" : "Schedule"}
                    </button>
                  ))}
                </div>
                {startMode === "later" && (
                  <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500" />
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button onClick={() => setStartFor(null)} disabled={!!busy} className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold">Cancel</button>
                  <button onClick={startDraft} disabled={!!busy}
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 flex items-center gap-2 disabled:opacity-60">
                    {busy ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
                    {startMode === "later" ? "Schedule" : "Start now"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
