"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Link2, Loader2, Pencil, Scissors, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";

type Row = { _id: string; code: string; title: string; target: string; on: boolean; clicks: number; lastClickAt: string | null; createdAt: string; week: number[] };
const err = (e: unknown) => toast.error((e as Error).message);
const icon = "rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900";

export default function LinksPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [form, setForm] = useState({ target: "", code: "", title: "" });
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState("");
  const [edit, setEdit] = useState<{ id: string; target: string; title: string } | null>(null);
  const site = typeof window === "undefined" ? "" : window.location.origin;
  const load = useCallback(() => call<{ success: boolean; links: Row[] }>("/api/links").then((r) => setRows(r.links)).catch(err), []);
  useEffect(() => { load(); }, [load]);

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(`${site}/l/${code}`);
      setCopied(code);
      setTimeout(() => setCopied((c) => (c === code ? "" : c)), 2000);
    } catch { toast.info(`${site}/l/${code}`); }
  };
  const make = async () => {
    setBusy(true);
    try {
      const r = await call<{ success: boolean; code: string }>("/api/links", "POST", form);
      setForm({ target: "", code: "", title: "" });
      await load();
      await copy(r.code);
      toast.success("Short link made and copied");
    } catch (e) { err(e); }
    setBusy(false);
  };
  const change = async (id: string, body: object) => {
    try { await call(`/api/links/${id}`, "PATCH", body); setEdit(null); await load(); } catch (e) { err(e); }
  };
  const remove = async (r: Row) => {
    if (!window.confirm(`Delete ${site}/l/${r.code}? Everyone who has this link will see that it is gone. This can't be undone.`)) return;
    try { await call(`/api/links/${r._id}`, "DELETE"); await load(); } catch (e) { err(e); }
  };
  const shown = (rows || []).filter((r) => `${r.code} ${r.title} ${r.target}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Shell loading={!rows}>
      <PageHeader icon={Scissors} title="Link Shortener" description="Make a long link short and see how many people open it." />
      <form onSubmit={(e) => { e.preventDefault(); make(); }} className={`${card} space-y-4`}>
        <label className={label}>Long link<input autoFocus value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} placeholder="https://example.com/diwali-offer?page=1" className={`${field} py-3`} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Your own ending (if you like)
            <span className="mt-1 flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white"><span className="max-w-[60%] shrink-0 truncate bg-slate-50 px-3 py-2 text-sm font-normal text-slate-600">{site.replace(/^https?:\/\//, "")}/l/</span><input value={form.code} maxLength={40} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="diwali" className="w-full min-w-0 border-0 bg-transparent px-3 py-2 text-sm font-normal text-slate-900 outline-none" /></span>
          </label>
          <label className={label}>Name for yourself (if you like)<input value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Diwali offer" className={field} /></label>
        </div>
        <button disabled={busy || !form.target.trim()} className={mainBtn}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Scissors size={15} />} Make short link</button>
      </form>

      {!!rows?.length && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your links" aria-label="Search your links" className={field} />}
      {rows && !shown.length && <div className={`${card} py-12 text-center text-sm text-slate-600`}><Link2 className="mx-auto mb-2 text-slate-400" />{rows.length ? "No link found." : "No short links yet. Make your first one above."}</div>}
      <ul className="space-y-3">
        {shown.map((r) => (
          <li key={r._id} className={card}>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1 basis-64">
                {r.title && <p className="text-xs font-semibold text-slate-600">{r.title}</p>}
                <p className={`break-all font-bold ${r.on ? "text-emerald-700" : "text-slate-500 line-through"}`}>{site.replace(/^https?:\/\//, "")}/l/{r.code}</p>
                <a href={r.target} target="_blank" rel="noopener noreferrer" className="mt-0.5 flex items-center gap-1 text-xs text-slate-600 hover:underline"><span className="truncate">{r.target}</span><ExternalLink size={12} className="shrink-0" /></a>
              </div>
              <div className="flex items-end gap-4">
                <div className="flex h-10 items-end gap-1" role="img" aria-label={`Last 7 days: ${r.week.join(", ")} clicks`} title="Clicks in the last 7 days">{r.week.map((n, i) => <span key={i} className="w-2 rounded-sm bg-emerald-500" style={{ height: `${Math.max(6, (n / Math.max(1, ...r.week)) * 100)}%`, opacity: n ? 1 : 0.25 }} />)}</div>
                <div><p className="text-2xl font-extrabold leading-none">{r.clicks.toLocaleString("en-IN")}</p><p className="text-xs text-slate-600">click{r.clicks === 1 ? "" : "s"}</p></div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => copy(r.code)} className={`${plainBtn} !px-3 !py-2`}>{copied === r.code ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button>
                <button onClick={() => setEdit(edit?.id === r._id ? null : { id: r._id, target: r.target, title: r.title })} aria-label={`Change ${r.code}`} title="Change" className={icon}><Pencil size={15} /></button>
                <button onClick={() => remove(r)} aria-label={`Delete ${r.code}`} title="Delete" className={icon}><Trash2 size={15} /></button>
              </div>
            </div>
            {edit?.id === r._id && (
              <form onSubmit={(e) => { e.preventDefault(); change(r._id, { target: edit.target, title: edit.title }); }} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <label className={label}>Where it goes<input value={edit.target} onChange={(e) => setEdit({ ...edit, target: e.target.value })} className={field} /></label>
                <label className={label}>Name for yourself<input value={edit.title} maxLength={80} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className={field} /></label>
                <div className="flex flex-wrap gap-2"><button className={mainBtn}>Save</button><button type="button" onClick={() => change(r._id, { on: !r.on })} className={plainBtn}>{r.on ? "Switch this link off" : "Switch this link on"}</button></div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </Shell>
  );
}
