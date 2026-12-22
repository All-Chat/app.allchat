/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import MessageContactButton from "@/components/MessageContactButton";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  Inbox, Search, Download, Kanban, Trash2, X, Phone, Mail, CheckCircle2, AlertCircle, Clock, UserPlus, CalendarDays, ChevronLeft, ChevronRight,
  MessageCircle, Settings2, ClipboardList, Send,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, PlatformBadge, Spinner, EmptyState, timeAgo, fmtNum } from "@/components/meta/MetaUI";
import { StatCard } from "@/components/ui/Charts";

export default function LeadSubmissionsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [data, setData] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [formId, setFormId] = useState("");
  const [platform, setPlatform] = useState("");
  const [crm, setCrm] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<any | null>(null);
  const [stages, setStages] = useState<any[]>([]);
  const [pushTo, setPushTo] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [waQuote, setWaQuote] = useState<{ ids: string[]; count: number; skipped: number; price: number; total: number; template: string } | null>(null);

  const params = useCallback(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (formId) p.set("formId", formId);
    if (platform) p.set("platform", platform);
    if (crm) p.set("crm", crm);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    return p;
  }, [q, formId, platform, crm, from, to]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const p = params();
      p.set("page", String(page));
      setData(await api(`/api/meta/leads?${p}`));
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }, [params, page, show]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);
  useEffect(() => setPage(1), [q, formId, platform, crm, from, to]);
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("formId");
    if (f) setFormId(f);
  }, []);
  useEffect(() => {
    api("/api/meta/leads/settings")
      .then((r) => setStages(r.stages))
      .catch(() => {});
  }, []);

  // New leads arrive by webhook: refresh every 30 s
  useEffect(() => {
    const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, [load]);

  const push = async (ids: string[]) => {
    setWorking("push");
    try {
      const r = await api("/api/meta/leads", { method: "POST", json: { action: "push", ids, leadTypeId: pushTo || undefined } });
      show(r.failed ? `${r.synced} added to pipeline, ${r.failed} not: ${r.errors.join(" ")}` : `${r.synced} lead(s) added to the Lead Pipeline.`, r.failed ? "error" : "success");
      setSel([]);
      load();
      if (open) setOpen(null);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const quoteWhatsApp = async (ids: string[]) => {
    setWorking("wa");
    try {
      const q = await api("/api/meta/leads", { method: "POST", json: { action: "whatsapp-quote", ids } });
      if (!q.count) show(q.skipped ? "None of these leads has a complete phone number." : "Nothing to send.", "error");
      else setWaQuote({ ids, ...q });
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const sendWhatsApp = async () => {
    if (!waQuote) return;
    setWorking("wa");
    try {
      const r = await api("/api/meta/leads", { method: "POST", json: { action: "whatsapp", ids: waQuote.ids } });
      show(r.failed ? `${r.sent} sent, ${r.failed} failed: ${r.errors.join(" ")}` : `WhatsApp sent to ${r.sent} lead(s).`, r.failed ? "error" : "success");
      setWaQuote(null);
      setSel([]);
      setOpen(null);
      load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const del = async () => {
    setWorking("del");
    try {
      const r = await api("/api/meta/leads", { method: "POST", json: { action: "delete", ids: sel } });
      show(`${r.deleted} lead(s) removed from AllChat.`);
      setSel([]);
      setConfirmDel(false);
      load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const exportXlsx = async () => {
    setWorking("export");
    try {
      const p = params();
      p.set("all", "1");
      const r = await api(`/api/meta/leads?${p}`);
      const keys = Array.from(new Set(r.leads.flatMap((l: any) => Object.keys(l.fields || {})))) as string[];
      const rows = r.leads.map((l: any) => ({
        "Received": new Date(l.createdTime).toLocaleString("en-IN"),
        Name: l.name,
        Phone: l.phone,
        Email: l.email,
        Platform: l.platform,
        Form: l.formName,
        Campaign: l.campaignName,
        Ad: l.adName,
        Organic: l.isOrganic ? "Yes" : "No",
        "In pipeline": l.crm?.synced ? l.crm.leadTypeName : "No",
        ...Object.fromEntries(keys.map((k) => [k.replace(/_/g, " "), l.fields?.[k] || ""])),
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Leads");
      XLSX.writeFile(wb, `meta-leads-${new Date().toISOString().slice(0, 10)}.xlsx`);
      show(`Exported ${rows.length} lead(s).`);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const leads = data?.leads || [];
  const allOn = leads.length > 0 && leads.every((l: any) => sel.includes(l._id));
  const s = data?.stats || { total: 0, last7: 0, synced: 0, instagram: 0 };

  return (
    <MetaPage
      icon={Inbox}
      title="Lead Submissions"
      description="Everyone who filled in your Facebook & Instagram instant forms."
      status={status}
      loading={loading}
      need="leads"
      wide
      permission="manageLeads"
      actions={
        <>
          <Link href="/lead-ads/forms" className={btn.secondary}>
            <ClipboardList className="h-4 w-4" /> Forms
          </Link>
          <button onClick={exportXlsx} disabled={!!working || !data?.total} className={btn.secondary}>
            {working === "export" ? <Spinner /> : <Download className="h-4 w-4" />} Export Excel
          </button>
        </>
      }
    >
      {toast}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="All leads" value={s.total} icon={UserPlus} tone="emerald" />
        <StatCard label="Last 7 days" value={s.last7} icon={CalendarDays} tone="sky" />
        <StatCard label="In Lead Pipeline" value={s.synced} icon={Kanban} tone="violet" hint={s.total ? `${Math.round((s.synced / s.total) * 100)}%` : undefined} />
        <StatCard label="From Instagram" value={s.instagram} icon={MessageCircle} tone="rose" hint={`${fmtNum(s.total - s.instagram)} from Facebook`} />
      </div>

      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, email, campaign…" className={`${input} pl-9`} />
          </div>
          <select value={formId} onChange={(e) => setFormId(e.target.value)} className={`${input} w-auto`}>
            <option value="">All forms</option>
            {(data?.forms || []).map((f: any) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.count})
              </option>
            ))}
          </select>
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className={`${input} w-auto`}>
            <option value="">FB + IG</option>
            <option value="facebook">Facebook</option>
            <option value="instagram">Instagram</option>
          </select>
          <select value={crm} onChange={(e) => setCrm(e.target.value)} className={`${input} w-auto`}>
            <option value="">Any CRM status</option>
            <option value="synced">In pipeline</option>
            <option value="pending">Not in pipeline</option>
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${input} w-auto`} title="From" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${input} w-auto`} title="To" />
        </div>

        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-emerald-100 bg-emerald-50/60 px-4 py-2.5 text-sm">
            <span className="font-semibold text-emerald-800">{sel.length} selected</span>
            <select value={pushTo} onChange={(e) => setPushTo(e.target.value)} className="rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-xs">
              <option value="">Stage from Sync Settings</option>
              {stages.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
            <button onClick={() => push(sel)} disabled={!!working} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
              {working === "push" ? <Spinner className="h-3.5 w-3.5" /> : <Kanban className="h-3.5 w-3.5" />} Add to pipeline
            </button>
            <button onClick={() => quoteWhatsApp(sel)} disabled={!!working} className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white">
              {working === "wa" ? <Spinner className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" />} Send WhatsApp
            </button>
            {!confirmDel ? (
              <button onClick={() => setConfirmDel(true)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50">
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-rose-700">
                Remove from AllChat (stays in Meta)?
                <button onClick={del} className="rounded bg-rose-600 px-2 py-1 font-semibold text-white">
                  Yes
                </button>
                <button onClick={() => setConfirmDel(false)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
            <button onClick={() => setSel([])} className="ml-auto text-xs text-slate-500 hover:text-slate-700">
              Clear
            </button>
          </div>
        )}

        {!data && busy ? (
          <div className="flex justify-center py-16">
            <Spinner className="h-6 w-6 text-emerald-600" />
          </div>
        ) : leads.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title={data?.stats?.total ? "No leads match these filters" : "No leads yet"}
            text={data?.stats?.total ? undefined : "When someone submits one of your instant forms it shows up here within seconds. Already have leads in Meta? Download them from Lead Forms."}
            action={!data?.stats?.total && <Link href="/lead-ads/forms" className={btn.primary}><ClipboardList className="h-4 w-4" /> Go to Lead Forms</Link>}
          />
        ) : (
          <div className={`overflow-x-auto ${busy ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="w-10 px-4 py-3">
                    <input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? [] : leads.map((l: any) => l._id))} className="h-4 w-4 accent-emerald-600" />
                  </th>
                  <th className="px-2 py-3">Lead</th>
                  <th className="px-2 py-3">Contact</th>
                  <th className="px-2 py-3">Form / campaign</th>
                  <th className="px-2 py-3">CRM</th>
                  <th className="px-2 py-3">WhatsApp</th>
                  <th className="px-2 py-3">Received</th>
                  <th className="px-2 py-3">Message</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l: any) => (
                  <tr key={l._id} onClick={() => setOpen(l)} className="cursor-pointer border-b border-slate-50 hover:bg-slate-50/70">
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={sel.includes(l._id)}
                        onChange={() => setSel((s) => (s.includes(l._id) ? s.filter((x) => x !== l._id) : [...s, l._id]))}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-semibold text-slate-800">{l.name}</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <PlatformBadge platform={l.platform} />
                        {l.isOrganic && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-500">Organic</span>}
                      </div>
                    </td>
                    <td className="px-2 py-3 text-xs">
                      {l.phone ? <p className="font-medium text-slate-700">+{l.phone}</p> : <p className="text-slate-400">No phone</p>}
                      {l.email && <p className="truncate text-slate-500">{l.email}</p>}
                    </td>
                    <td className="max-w-[260px] px-2 py-3 text-xs">
                      <p className="truncate font-medium text-slate-700">{l.formName || l.formId}</p>
                      <p className="truncate text-slate-500">{l.campaignName ? `${l.campaignName}${l.adName ? ` · ${l.adName}` : ""}` : l.pageName}</p>
                    </td>
                    <td className="px-2 py-3 text-xs">
                      {l.crm?.synced ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> {l.crm.leadTypeName}
                        </span>
                      ) : l.crm?.error ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700" title={l.crm.error}>
                          <AlertCircle className="h-3 w-3" /> Needs attention
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Clock className="h-3 w-3" /> Not yet
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-3 text-xs">
                      <WaChip w={l.whatsapp} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-xs text-slate-500" title={new Date(l.createdTime).toLocaleString("en-IN")}>
                      {timeAgo(l.createdTime)}
                    </td>
                    <td className="px-2 py-3"><MessageContactButton phone={l.phone} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
            <span className="text-slate-500">
              Page {data.page} of {data.pages} · {fmtNum(data.total)} leads
            </span>
            <div className="flex gap-1">
              <button onClick={() => setPage((p) => p - 1)} disabled={page <= 1} className={btn.ghost}>
                <ChevronLeft className="h-4 w-4" /> Prev
              </button>
              <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.pages} className={btn.ghost}>
                Next <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[2px]" onClick={() => setOpen(null)}>
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <p className="text-lg font-bold text-slate-900">{open.name}</p>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <PlatformBadge platform={open.platform} /> {new Date(open.createdTime).toLocaleString("en-IN")}
                </div>
              </div>
              <button onClick={() => setOpen(null)} className={btn.ghost} aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="flex flex-wrap gap-2">
                {open.phone && (
                  <>
                    <a href={`tel:+${open.phone}`} className={btn.secondary}>
                      <Phone className="h-4 w-4" /> Call
                    </a>
                    <Link href={`/chat?phone=${open.phone}`} className={btn.secondary}>
                      <MessageCircle className="h-4 w-4" /> WhatsApp in AllChat
                    </Link>
                  </>
                )}
                {open.email && (
                  <a href={`mailto:${open.email}`} className={btn.secondary}>
                    <Mail className="h-4 w-4" /> Email
                  </a>
                )}
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Answers</p>
                <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                  {Object.entries(open.fields || {}).map(([k, v]) => (
                    <div key={k} className="flex gap-3 px-3 py-2">
                      <dt className="w-32 shrink-0 capitalize text-slate-500">{k.replace(/_/g, " ")}</dt>
                      <dd className="break-words font-medium text-slate-800">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Source</p>
                <dl className="space-y-1.5 text-sm">
                  {[
                    ["Page", open.pageName],
                    ["Form", open.formName],
                    ["Campaign", open.campaignName],
                    ["Ad set", open.adsetName],
                    ["Ad", open.adName],
                    ["Type", open.isOrganic ? "Organic (no ad)" : "Paid ad"],
                    ["Lead ID", open.leadgenId],
                  ]
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k} className="flex gap-3">
                        <dt className="w-24 shrink-0 text-slate-500">{k}</dt>
                        <dd className="break-all text-slate-800">{v}</dd>
                      </div>
                    ))}
                </dl>
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-4 text-sm">
                <MessageCircle className="h-4 w-4 text-[#25D366]" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-800">WhatsApp</p>
                  <div className="mt-0.5">
                    <WaChip w={open.whatsapp} long />
                  </div>
                </div>
                {open.phone && (
                  <button onClick={() => quoteWhatsApp([open._id])} disabled={!!working} className={btn.secondary}>
                    {working === "wa" ? <Spinner /> : <Send className="h-4 w-4" />} {open.whatsapp?.status === "sent" ? "Send again" : "Send now"}
                  </button>
                )}
              </div>
              <div className="rounded-xl bg-slate-50 p-4 text-sm">
                {open.crm?.synced ? (
                  <p className="flex items-center gap-2 text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" /> In Lead Pipeline → <b>{open.crm.leadTypeName}</b> ({timeAgo(open.crm.syncedAt)})
                  </p>
                ) : (
                  <>
                    {open.crm?.error && <p className="mb-2 flex items-start gap-2 text-amber-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {open.crm.error}</p>}
                    <div className="flex gap-2">
                      <select value={pushTo} onChange={(e) => setPushTo(e.target.value)} className={`${input} py-2`}>
                        <option value="">Stage from Sync Settings</option>
                        {stages.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name}
                          </option>
                        ))}
                      </select>
                      <button onClick={() => push([open._id])} disabled={!!working} className={btn.primary}>
                        {working === "push" ? <Spinner /> : <Kanban className="h-4 w-4" />} Add
                      </button>
                    </div>
                    {stages.length === 0 && (
                      <p className="mt-2 text-xs text-slate-500">
                        No pipeline stages yet — create one in <Link href="/lead-management" className="font-semibold text-emerald-700 underline">Lead Pipeline</Link>.
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="border-t border-slate-100 p-4">
              <Link href="/lead-ads/settings" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700">
                <Settings2 className="h-3.5 w-3.5" /> Lead sync settings
              </Link>
            </div>
          </div>
        </div>
      )}
      {waQuote && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={() => setWaQuote(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#25D366]">
              <MessageCircle className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Send WhatsApp to {waQuote.count} lead{waQuote.count === 1 ? "" : "s"}?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Template <b>{waQuote.template}</b>
              {waQuote.price > 0 ? (
                <>
                  {" "}
                  · about <b>₹{waQuote.price.toFixed(2)}</b> each, <b>₹{waQuote.total.toFixed(2)}</b> in total from your wallet
                </>
              ) : null}
              .{waQuote.skipped ? ` ${waQuote.skipped} lead(s) without a complete phone number will be skipped.` : ""}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setWaQuote(null)} className={btn.secondary}>
                Cancel
              </button>
              <button onClick={sendWhatsApp} disabled={working === "wa"} className={btn.primary}>
                {working === "wa" ? <Spinner /> : <Send className="h-4 w-4" />} Yes, send
              </button>
            </div>
          </div>
        </div>
      )}
    </MetaPage>
  );
}

function WaChip({ w, long }: { w?: any; long?: boolean }) {
  if (!w?.status) return <span className="text-slate-400">{long ? "Not sent" : "—"}</span>;
  if (w.status === "sent")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700" title={w.template}>
        <CheckCircle2 className="h-3 w-3" /> Sent{long && w.at ? ` ${timeAgo(w.at)}${w.template ? ` · ${w.template}` : ""}` : ""}
      </span>
    );
  if (w.status === "sending")
    return (
      <span className="inline-flex items-center gap-1 text-amber-600">
        <Clock className="h-3 w-3" /> Sending…
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700" title={w.error || ""}>
      <AlertCircle className="h-3 w-3" /> {long ? w.error || "Failed" : "Failed"}
    </span>
  );
}
