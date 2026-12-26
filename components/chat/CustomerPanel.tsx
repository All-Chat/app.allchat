"use client";

/** Live Chat, right side: everything about this customer, and changing it. */
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, FileText, Link2, Loader2, Pencil, Play, Plus, X } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { chatFileUrl, downloadFile } from "@/lib/download-file";
import { rupees } from "@/lib/quote-math";

type Named = { _id: string; name: string };
type Field = { key: string; label: string; type: string; options: string[] };
type Info = {
  success: boolean; name: string; email: string; tags: string[]; customFields: Record<string, string>; saved: boolean; fields: Field[]; allTags: string[]; points: number | null;
  orders: { _id: string; orderNumber?: string; total: number; status: string; createdAt: string }[]; tickets: { _id: string; no: number; title: string; status: string }[]; quotes: { _id: string; no: number; total: number; status: string; token: string }[];
  paid: { n: number; total: number } | null; pipelines: Named[]; allPipelines: Named[]; optedOut: boolean; since: string | null; assigned: { id: string; name: string } | null;
};
type Item = { _id: string; type: string; media: string; text: string; mine: boolean; at: string };
const card = "mt-3 bg-white p-4 shadow-sm", head = "mb-2 text-xs font-bold text-emerald-700", input = "mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900";
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const STATE: Record<string, string> = { sent: "waiting", declined: "not accepted", NEW: "new", CONFIRMED: "confirmed", SHIPPED: "sent", DELIVERED: "delivered", CANCELLED: "cancelled", waiting: "waiting for the customer" };
export const mediaSrc = (m: string) => chatFileUrl(m);

export default function CustomerPanel({ phone, number, avatar, onClose, onName, onImage, onAssign }: { phone: string; number: string; avatar: React.ReactNode; onClose: () => void; onName: (name: string) => void; onImage: (src: string) => void; onAssign: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ name: string; email: string; fields: Record<string, string> } | null>(null);
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"media" | "files" | "links">("media");
  const [items, setItems] = useState<{ kind: string; list: Item[] } | null>(null);

  useEffect(() => {
    let on = true;
    call<Info>(`/api/chat/customer?phone=${phone}&number=${encodeURIComponent(number)}`).then((r) => on && setInfo(r)).catch((e) => on && setError(e.message));
    return () => { on = false; };
  }, [phone, number]);
  useEffect(() => {
    let on = true;
    call<{ success: boolean; items: Item[] }>(`/api/chat/media?phone=${phone}&number=${encodeURIComponent(number)}&kind=${kind}`).then((r) => on && setItems({ kind, list: r.items })).catch(() => on && setItems({ kind, list: [] }));
    return () => { on = false; };
  }, [phone, number, kind]);
  const save = useCallback(async (body: object) => {
    setBusy(true);
    try { const r = await call<Info>("/api/chat/customer", "PATCH", { phone, number, ...body }); setInfo(r); onName(r.name); return true; } catch (e) { toast.error((e as Error).message); return false; } finally { setBusy(false); }
  }, [phone, number, onName]);
  const addTag = async () => { if (tag.trim() && (await save({ addTag: tag.trim() }))) setTag(""); };
  const shown = items?.kind === kind ? items.list : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-4 bg-[#00a884] px-4 text-white md:h-[60px]"><button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-white/10"><ArrowLeft className="h-5 w-5" /></button><p className="text-lg font-medium">Customer</p></div>
      <div className="flex-1 overflow-y-auto pb-6">
        <div className="flex flex-col items-center bg-white p-5 text-center shadow-sm">
          {avatar}
          <h2 className="mt-3 break-words text-lg font-semibold text-gray-900">{info?.name || `+${phone}`}</h2>
          <p className="text-sm text-gray-600">+{phone}</p>
          {info?.since && <p className="mt-1 text-xs text-gray-600">Customer since {day(info.since)}</p>}
        </div>
        {error && <p role="alert" className={`${card} text-sm text-red-700`}>{error}</p>}
        {!info && !error && <Loader2 className="mx-auto mt-8 animate-spin text-emerald-600" />}
        {info && (
          <>
            <div className={card}>
              <div className="flex items-center justify-between"><p className={head}>Details</p>{!edit && <button onClick={() => setEdit({ name: info.name, email: info.email, fields: Object.fromEntries(info.fields.map((f) => [f.key, String(info.customFields[f.key] ?? "")])) })} className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"><Pencil size={12} /> Change</button>}</div>
              {edit ? (
                <form onSubmit={async (e) => { e.preventDefault(); if (await save(edit)) setEdit(null); }} className="space-y-3 text-xs font-semibold text-gray-700">
                  <label className="block">Name<input autoFocus maxLength={120} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={input} /></label>
                  <label className="block">Email<input type="email" maxLength={200} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} className={input} /></label>
                  {info.fields.map((f) => { const v = edit.fields[f.key], set = (x: string) => setEdit({ ...edit, fields: { ...edit.fields, [f.key]: x } }); return <label key={f.key} className="block">{f.label}{f.type === "select" ? <select value={v} onChange={(e) => set(e.target.value)} className={input}><option value="" />{f.options.map((o) => <option key={o}>{o}</option>)}</select> : <input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={v} onChange={(e) => set(e.target.value)} className={input} />}</label>; })}
                  <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white disabled:opacity-50">Save</button><button type="button" onClick={() => setEdit(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm">Cancel</button></div>
                </form>
              ) : (
                <dl className="space-y-1.5 text-sm">
                  {[["Email", info.email], ...info.fields.map((f) => [f.label, String(info.customFields[f.key] ?? "")])].filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-gray-600">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-gray-900">{v}</dd></div>)}
                  {!info.email && !info.fields.some((f) => info.customFields[f.key]) && <p className="text-gray-600">Nothing written down yet.</p>}
                </dl>
              )}
            </div>
            <div className={card}>
              <p className={head}>Tags</p>
              <div className="flex flex-wrap gap-1.5">{info.tags.map((t) => <span key={t} className="flex items-center gap-1 rounded-full bg-emerald-50 py-1 pl-2.5 pr-1.5 text-xs font-semibold text-emerald-800">{t}<button disabled={busy} onClick={() => save({ removeTag: t })} aria-label={`Take the tag ${t} off`} className="rounded-full p-0.5 hover:bg-emerald-100"><X size={12} /></button></span>)}{!info.tags.length && <span className="text-sm text-gray-600">No tags yet.</span>}</div>
              <form onSubmit={(e) => { e.preventDefault(); addTag(); }} className="mt-2 flex gap-2"><input list="ac-tags" value={tag} maxLength={60} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag" aria-label="Add a tag" className={`${input} !mt-0`} /><datalist id="ac-tags">{info.allTags.filter((t) => !info.tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist><button disabled={busy || !tag.trim()} aria-label="Add" className="rounded-lg bg-emerald-600 px-3 text-white disabled:opacity-50"><Plus size={16} /></button></form>
            </div>
            <div className={card}>
              <p className={head}>Taken care of by</p>
              <div className="flex items-center justify-between text-sm"><b className="text-gray-900">{info.assigned?.name || "Nobody yet"}</b><button onClick={onAssign} className="text-xs font-semibold text-emerald-700 hover:underline">Change</button></div>
              {!!info.allPipelines.length && <label className="mt-3 block text-xs font-semibold text-gray-700">Lead pipeline{info.pipelines.length > 0 && `: ${info.pipelines.map((p) => p.name).join(", ")}`}<select disabled={busy} value="" onChange={(e) => e.target.value && save({ pipeline: e.target.value })} className={input}><option value="">Add to a pipeline…</option>{info.allPipelines.filter((p) => !info.pipelines.some((x) => x._id === p._id)).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></label>}
              <label className="mt-3 flex items-center gap-2 text-sm text-gray-800"><input type="checkbox" disabled={busy} checked={info.optedOut} onChange={(e) => (e.target.checked || window.confirm("Send campaigns to this customer again? Do this only when they asked for it.")) && save({ optedOut: e.target.checked })} className="h-4 w-4 accent-emerald-600" /> Gets no campaigns (opted out)</label>
            </div>
            {(info.points !== null || info.paid || info.orders.length > 0 || info.quotes.length > 0 || info.tickets.length > 0) && (
              <div className={`${card} space-y-3 text-sm`}>
                <p className={`${head} !mb-0`}>Business with this customer</p>
                {info.points !== null && <p className="flex justify-between"><span className="text-gray-600">Loyalty points</span><b>{info.points}</b></p>}
                {info.paid && <p className="flex justify-between"><span className="text-gray-600">Paid in the chat ({info.paid.n})</span><b>{rupees(info.paid.total)}</b></p>}
                {info.orders.map((o) => <a key={o._id} href={`/ecommerce/orders/${o._id}`} className="flex justify-between gap-3 hover:underline"><span className="text-gray-600">Order {o.orderNumber || ""}, {STATE[o.status] || o.status}</span><b>{rupees(o.total)}</b></a>)}
                {info.quotes.map((q) => <a key={q._id} href={`/quote/${q.token}`} target="_blank" rel="noopener noreferrer" className="flex justify-between gap-3 hover:underline"><span className="text-gray-600">Quotation {q.no}, {STATE[q.status] || q.status}</span><b>{rupees(q.total)}</b></a>)}
                {info.tickets.map((t) => <a key={t._id} href="/tickets?status=all" className="flex justify-between gap-3 hover:underline"><span className="min-w-0 truncate text-gray-600">Ticket {t.no}: {t.title}</span><b className="shrink-0">{STATE[t.status] || t.status}</b></a>)}
              </div>
            )}
            <div className={card}>
              <div className="mb-3 flex gap-2">{([["media", "Photos"], ["files", "Files"], ["links", "Links"]] as const).map(([id, name]) => <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)} className={`rounded-full px-3 py-1 text-xs font-bold ${kind === id ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700"}`}>{name}</button>)}</div>
              {!shown ? <Loader2 className="mx-auto animate-spin text-emerald-600" /> : !shown.length ? <p className="text-sm text-gray-600">Nothing here yet.</p>
                : kind === "media" ? <div className="grid grid-cols-3 gap-1.5">{shown.map((m) => m.type === "image"
                  // eslint-disable-next-line @next/next/no-img-element -- a photo from the chat
                  ? <button key={m._id} onClick={() => onImage(mediaSrc(m.media))} aria-label="Open the photo" className="aspect-square overflow-hidden rounded-lg bg-gray-100"><img src={mediaSrc(m.media)} alt="" loading="lazy" className="h-full w-full object-cover" /></button>
                  : <a key={m._id} href={mediaSrc(m.media)} target="_blank" rel="noopener noreferrer" aria-label="Open the video" className="flex aspect-square items-center justify-center rounded-lg bg-gray-200 text-gray-700"><Play size={22} /></a>)}</div>
                : <ul className="space-y-2">{shown.map((m) => <li key={m._id}><a href={kind === "links" ? m.text : mediaSrc(m.media)} onClick={(e) => { if (kind === "links") return; e.preventDefault(); downloadFile(chatFileUrl(m.media, true)); }} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-gray-800 hover:underline">{kind === "links" ? <Link2 size={15} className="shrink-0" /> : <FileText size={15} className="shrink-0" />}<span className="min-w-0 flex-1 truncate">{m.text || (m.type === "audio" ? "Voice note" : "File")}</span><span className="shrink-0 text-xs text-gray-600">{day(m.at)}</span></a></li>)}</ul>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
