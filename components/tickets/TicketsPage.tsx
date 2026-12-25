"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Loader2, MessageCircle, Search, TicketCheck, Trash2, Workflow } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";

type Note = { text: string; byName: string; at: string; system: boolean };
type Ticket = { _id: string; no: number; phone: string; phoneNumberId: string; name: string; title: string; status: "open" | "waiting" | "solved"; urgent: boolean; assignedTo: string; assignedName: string; notes: Note[]; createdByName: string; createdAt: string; updatedAt: string; lateAt?: string | null };
type Data = { success: boolean; tickets: Ticket[]; counts: Record<string, number>; team: { id: string; name: string }[] };
const TABS: [string, string][] = [["open", "Open"], ["waiting", "Waiting for the customer"], ["mine", "Mine"], ["late", "Late"], ["solved", "Solved"], ["all", "All"]];
const when = (d: string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function TicketsPage() {
  const [tab, setTab] = useState(() => { const s = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("status") || ""; return TABS.some(([id]) => id === s) ? s : "open"; });
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState("");
  const [note, setNote] = useState("");
  const [tell, setTell] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSearch(q), 300); return () => clearTimeout(t); }, [q]);
  const load = useCallback(() => call<Data>(`/api/tickets?status=${tab}&q=${encodeURIComponent(search)}`).then(setData).catch((e) => toast.error(e.message)), [tab, search]);
  useEffect(() => { load(); const t = setInterval(() => !document.hidden && load(), 30_000); return () => clearInterval(t); }, [load]);
  const change = async (t: Ticket, body: object, done?: string) => {
    setBusy(true);
    try {
      const r = await call<{ success: boolean; told?: boolean }>(`/api/tickets/${t._id}`, "PATCH", body);
      if ("note" in body) setNote("");
      if (done) toast.success(r.told ? `${done}. The customer was told.` : done);
      if (r.told === false) toast.info("The customer was not told, because they have not written in the last 24 hours.");
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const remove = async (t: Ticket) => {
    if (!window.confirm(`Delete ticket ${t.no} with all its notes? This can't be undone.`)) return;
    try { await call(`/api/tickets/${t._id}`, "DELETE"); await load(); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Shell loading={!data}>
      {data && (
        <>
          <PageHeader icon={TicketCheck} title="Tickets" description="Requests that stay on the list until they are solved. Make one in Live Chat, in the menu with three dots, or let a workflow ask the customer." actions={<a href="/workflows?new=ticket" className={plainBtn}><Workflow size={16} /> Make a ticket workflow</a>} />
          <div className="flex flex-wrap items-center gap-2">
            {TABS.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${tab === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{name}{id !== "all" && id !== "solved" && data.counts[id] ? ` ${data.counts[id]}` : ""}</button>)}
            <div className="relative w-full sm:ml-auto sm:w-64"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number, name or words" aria-label="Search the tickets" className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm" /></div>
          </div>
          {!data.tickets.length && <p className={`${card} py-12 text-center text-sm text-slate-600`}>{search ? "No ticket found." : tab === "open" ? "No open tickets. Well done!" : "Nothing here."}</p>}
          <ul className="space-y-3">
            {data.tickets.map((t) => {
              const on = open === t._id;
              return (
                <li key={t._id} className={card}>
                  <button onClick={() => { setOpen(on ? "" : t._id); setNote(""); }} aria-expanded={on} className="flex w-full items-start gap-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-xs text-slate-600"><b>#{t.no}</b> {t.name || `+${t.phone}`}{t.urgent && t.status !== "solved" && <span className="flex items-center gap-1 rounded-lg bg-red-50 px-2 py-0.5 font-semibold text-red-700"><AlertTriangle size={12} /> Urgent</span>}{t.lateAt && t.status !== "solved" && <span className="rounded-lg bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">Late</span>}</span>
                      <span className="mt-0.5 block break-words font-semibold text-slate-900">{t.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-600">{t.assignedName || "Nobody takes care of it yet"} · {when(t.updatedAt)}</span>
                    </span>
                    <ChevronDown size={18} className={`mt-2 shrink-0 text-slate-500 transition-transform ${on ? "rotate-180" : ""}`} />
                  </button>
                  {on && (
                    <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className={label}>State<select value={t.status} disabled={busy} onChange={(e) => change(t, { status: e.target.value, tell: tell && e.target.value === "solved" }, "Saved")} className={field}><option value="open">Open</option><option value="waiting">Waiting for the customer</option><option value="solved">Solved</option></select></label>
                        <label className={label}>Who takes care of it?<select value={t.assignedTo} disabled={busy} onChange={(e) => change(t, { assignedTo: e.target.value }, "Saved")} className={field}><option value="">Nobody</option>{data.team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                      </div>
                      {t.status !== "solved" && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Tell the customer on WhatsApp when it is solved</label>}
                      <ul className="space-y-2">{t.notes.map((n, i) => <li key={i} className={n.system ? "text-xs text-slate-600" : "rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-800"}>{!n.system && <span className="block whitespace-pre-wrap break-words">{n.text}</span>}<span className="text-xs text-slate-600">{n.system ? `${n.text}, ` : ""}{n.byName}, {when(n.at)}</span></li>)}</ul>
                      <form onSubmit={(e) => { e.preventDefault(); change(t, { note }); }} className="flex gap-2"><input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Note for your team" aria-label="Note for your team" className={`${field} !mt-0`} /><button disabled={busy || !note.trim()} className={mainBtn}>{busy ? <Loader2 size={14} className="animate-spin" /> : "Add"}</button></form>
                      <div className="flex flex-wrap gap-2">
                        <a href={`/chat?phone=${t.phone}&number=${t.phoneNumberId}`} className={plainBtn}><MessageCircle size={15} /> Open the chat</a>
                        <button disabled={busy} onClick={() => change(t, { urgent: !t.urgent }, "Saved")} className={plainBtn}>{t.urgent ? "Not urgent" : "Mark as urgent"}</button>
                        <button disabled={busy} onClick={() => remove(t)} className={`${plainBtn} !text-red-700`}><Trash2 size={15} /> Delete</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Shell>
  );
}
