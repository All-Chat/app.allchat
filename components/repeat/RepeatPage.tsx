"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarSync, Loader2, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";

type Row = { _id: string; name: string; every: "day" | "week" | "month"; nextAt: string; endAt: string | null; on: boolean; times: number; lastAt: string | null; note: string };
type Data = { success: boolean; list: Row[]; campaigns: { _id: string; name: string; templateName: string; totalMessages: number }[] };
const EVERY = { day: "Every day", week: "Every week", month: "Every month" };
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const when = (d: string) => new Date(d).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(11, 0, 0, 0); return local(d); };

export default function RepeatPage() {
  const [data, setData] = useState<Data | null>(null);
  const [f, setF] = useState({ campaignId: "", every: "week", firstAt: "", endAt: "" });
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<{ id: string; at: string } | null>(null);
  const load = useCallback(() => call<Data>("/api/repeat-campaigns").then(setData).catch((e) => toast.error(e.message)), []);
  useEffect(() => { load(); const t = setTimeout(() => setF((x) => ({ ...x, firstAt: tomorrow() })), 0); return () => clearTimeout(t); }, [load]);
  const c = data?.campaigns.find((x) => x._id === f.campaignId);
  const run = async (id: string, job: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try { await job(); toast.success(done); setEdit(null); await load(); return true; } catch (e) { toast.error((e as Error).message); return false; } finally { setBusy(""); }
  };
  const add = async () => {
    if (!window.confirm(`Send “${c!.name}” to ${c!.totalMessages} people ${EVERY[f.every as "day"].toLowerCase()}, first on ${when(f.firstAt)}? Each time costs the normal price.`)) return;
    if (await run("new", () => call("/api/repeat-campaigns", "POST", { ...f, firstAt: new Date(f.firstAt).toISOString() }), "The campaign repeats now")) setF({ ...f, campaignId: "" });
  };
  return (
    <Shell loading={!data}>
      {data && (
        <>
          <PageHeader icon={CalendarSync} title="Repeating Campaigns" description="Send a campaign again every day, week or month by itself." />
          <form onSubmit={(e) => { e.preventDefault(); add(); }} className={`${card} space-y-4`}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className={label}>Campaign<select required value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })} className={field}><option value="">Choose a campaign</option>{data.campaigns.map((x) => <option key={x._id} value={x._id}>{x.name} ({x.totalMessages} people)</option>)}</select></label>
              <label className={label}>How often<select value={f.every} onChange={(e) => setF({ ...f, every: e.target.value })} className={field}>{Object.entries(EVERY).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
              <label className={label}>First time<input required type="datetime-local" value={f.firstAt} onChange={(e) => setF({ ...f, firstAt: e.target.value })} className={field} /></label>
              <label className={label}>Last day (if you like)<input type="date" value={f.endAt} onChange={(e) => setF({ ...f, endAt: e.target.value })} className={field} /></label>
            </div>
            <p className="text-xs text-slate-600">It goes to the same people each time. Who wrote STOP is left out. No campaign yet? <Link href="/campaigns/create" className="font-semibold text-emerald-700 underline">Make one</Link> and save it.</p>
            <button disabled={!c || !f.firstAt || !!busy} className={mainBtn}>{busy === "new" ? <Loader2 size={15} className="animate-spin" /> : <CalendarSync size={15} />} Repeat it</button>
          </form>
          {!data.list.length && <p className={`${card} py-10 text-center text-sm text-slate-600`}>No repeating campaigns yet.</p>}
          <ul className="space-y-3">
            {data.list.map((r) => (
              <li key={r._id} className={card}>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="min-w-0 flex-1 basis-56"><p className={`break-words font-semibold ${r.on ? "" : "text-slate-500"}`}>{r.name}</p><p className="text-sm text-slate-600">{EVERY[r.every]}{r.endAt && ` until ${new Date(r.endAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`}. Sent {r.times} time{r.times === 1 ? "" : "s"}.</p></div>
                  <p className="text-sm">{r.on ? <>Next: <b>{when(r.nextAt)}</b></> : <b className="text-slate-600">Switched off</b>}</p>
                </div>
                {r.note && <p className="mt-2 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-800">Last time it was not sent: {r.note}</p>}
                {edit?.id === r._id && <form onSubmit={(e) => { e.preventDefault(); run(r._id, () => call("/api/repeat-campaigns", "PATCH", { id: r._id, nextAt: new Date(edit.at).toISOString(), on: true }), "Saved"); }} className="mt-3 flex flex-wrap items-end gap-2"><label className={label}>Next time<input required type="datetime-local" value={edit.at} onChange={(e) => setEdit({ id: r._id, at: e.target.value })} className={field} /></label><button disabled={!!busy} className={mainBtn}>Save</button></form>}
                <div className="mt-3 flex flex-wrap gap-2 [&>*]:!px-3 [&>*]:!py-1.5">
                  {r.on && <button disabled={!!busy} onClick={() => run(r._id, () => call("/api/repeat-campaigns", "PATCH", { id: r._id, on: false }), "Switched off")} className={plainBtn}>Switch off</button>}
                  <button onClick={() => setEdit(edit?.id === r._id ? null : { id: r._id, at: new Date(r.nextAt) > new Date() ? local(new Date(r.nextAt)) : tomorrow() })} className={plainBtn}>{r.on ? "Change the next time" : "Switch on"}</button>
                  <button disabled={!!busy} onClick={() => window.confirm(`Delete the repeating of “${r.name}”? Campaigns that were sent stay in the list.`) && run(r._id, () => call(`/api/repeat-campaigns?id=${r._id}`, "DELETE"), "Deleted")} className={`${plainBtn} !text-red-700`}><Trash2 size={14} /> Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Shell>
  );
}
