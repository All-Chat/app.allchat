"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Gift, Loader2, Minus, Plus } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import Switch from "@/components/ui/Switch";
import { pointsFor } from "@/lib/loyalty-math";

type Settings = { on: boolean; rupeesPerPoint: number; pointValue: number; minUse: number; fromOrders: boolean; fromPayments: boolean; notify: boolean; word: string };
type Form = Omit<Settings, "rupeesPerPoint" | "pointValue" | "minUse"> & { rupeesPerPoint: string; pointValue: string; minUse: string };
type Member = { _id: string; phone: string; name: string; points: number; earned: number; used: number };
type Data = { success: boolean; canEdit: boolean; settings: Settings; members: Member[]; pages: number; totals: { members: number; points: number; used: number } };
type Entry = { _id: string; points: number; note: string; byName: string; createdAt: string };
const err = (e: unknown) => toast.error((e as Error).message);
const n = (v: number) => v.toLocaleString("en-IN");
const rupees = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function History({ phone, version }: { phone: string; version: number }) {
  const [list, setList] = useState<Entry[] | null>(null);
  useEffect(() => { call<{ success: boolean; entries: Entry[] }>(`/api/loyalty?phone=${phone}`).then((r) => setList(r.entries)).catch(err); }, [phone, version]);
  if (!list) return <Loader2 className="mx-auto my-4 animate-spin text-emerald-600" />;
  return <ul className="divide-y divide-slate-100 rounded-xl bg-slate-50 px-3">{list.map((e) => <li key={e._id} className="flex items-center gap-3 py-2 text-sm"><b className={`w-16 shrink-0 ${e.points > 0 ? "text-emerald-700" : "text-red-700"}`}>{e.points > 0 ? "+" : ""}{n(e.points)}</b><span className="min-w-0 flex-1 break-words text-slate-700">{e.note}{e.byName && ` · ${e.byName}`}</span><span className="shrink-0 text-xs text-slate-600">{new Date(e.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}</span></li>)}</ul>;
}

export default function LoyaltyPage() {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState("");
  const { countries, code, setCode } = useCountries();
  const [give, setGive] = useState({ phone: "", name: "", points: "", note: "" });

  const load = useCallback(async () => {
    try {
      const d = await call<Data>(`/api/loyalty?q=${encodeURIComponent(q)}&page=${page}`);
      setData(d);
      setForm((f) => f || { ...d.settings, rupeesPerPoint: String(d.settings.rupeesPerPoint), pointValue: String(d.settings.pointValue), minUse: String(d.settings.minUse) });
    } catch (e) { err(e); }
  }, [q, page]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);

  const save = async (next: Form) => {
    setBusy("save");
    try {
      await call("/api/loyalty", "PUT", { ...next, rupeesPerPoint: Number(next.rupeesPerPoint), pointValue: Number(next.pointValue), minUse: Number(next.minUse) });
      setForm(next);
      toast.success(next.on ? "Saved. Loyalty points are on." : "Saved. Loyalty points are off.");
      await load();
    } catch (e) { err(e); }
    setBusy("");
  };
  const book = async (action: "give" | "use") => {
    const points = Number(give.points);
    if (action === "use" && !window.confirm(`Use ${n(points)} points? The customer gets ${rupees(points * (data?.settings.pointValue || 0))} off.`)) return;
    setBusy(action);
    try {
      const r = await call<{ success: boolean; balance: number }>("/api/loyalty", "POST", { action, code, ...give, points });
      toast.success(`${action === "give" ? "Points added" : `Points used. Give ${rupees(points * (data?.settings.pointValue || 0))} off`}. New balance: ${n(r.balance)}`);
      setGive({ phone: "", name: "", points: "", note: "" });
      setVersion((v) => v + 1);
      await load();
    } catch (e) { err(e); }
    setBusy("");
  };
  const example = form ? pointsFor(1000, Number(form.rupeesPerPoint)) : 0;

  return (
    <Shell loading={!data || !form}>
      {data && form && (
        <>
          <PageHeader icon={Gift} title="Loyalty Points" description="Customers collect points when they buy, and use them for money off." />
          <div className="grid gap-4 sm:grid-cols-3">
            {[["Customers with points", n(data.totals.members)], ["Points they have now", `${n(data.totals.points)} (${rupees(data.totals.points * data.settings.pointValue)})`], ["Points used so far", n(data.totals.used)]].map(([a, b]) => <div key={a} className={card}><p className="text-sm text-slate-600">{a}</p><p className="mt-1 text-xl font-extrabold">{b}</p></div>)}
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className={`${card} space-y-4`}>
              <Switch on={form.on} disabled={!!busy || !data.canEdit} onChange={(on) => save({ ...form, on })} label="Give points by themselves" hint="For paid orders and payment links, from now on. By hand always works." />
              <form onSubmit={(e) => { e.preventDefault(); save(form); }}>
                <fieldset disabled={!!busy || !data.canEdit} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className={label}>1 point for every ₹<input inputMode="decimal" value={form.rupeesPerPoint} onChange={(e) => setForm({ ...form, rupeesPerPoint: e.target.value })} className={field} /></label>
                    <label className={label}>1 point is worth ₹<input inputMode="decimal" value={form.pointValue} onChange={(e) => setForm({ ...form, pointValue: e.target.value })} className={field} /></label>
                    <label className={label}>Use at least (points)<input inputMode="numeric" value={form.minUse} onChange={(e) => setForm({ ...form, minUse: e.target.value })} className={field} /></label>
                  </div>
                  <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Example: who pays ₹1,000 gets {n(example)} point{example === 1 ? "" : "s"}, worth {rupees(example * (Number(form.pointValue) || 0))}.</p>
                  {([["fromOrders", "WhatsApp orders", "When they are paid, or delivered with cash on delivery"], ["fromPayments", "Payment links from Live Chat", ""], ["notify", "Tell the customer about new points", "Only within 24 hours of their last message"]] as const).map(([k, a, b]) => (
                    <label key={k} className="flex items-start gap-3 text-sm"><input type="checkbox" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span><b className="font-semibold">{a}</b>{b && <span className="block text-xs text-slate-600">{b}</span>}</span></label>
                  ))}
                  <label className={label}>Customers write this word to see their points (empty = off)<input value={form.word} maxLength={40} onChange={(e) => setForm({ ...form, word: e.target.value })} className={field} /></label>
                  {data.canEdit ? <button className={mainBtn}>{busy === "save" && <Loader2 size={14} className="animate-spin" />} Save</button> : <p className="text-xs text-slate-600">Only the main account can change this.</p>}
                </fieldset>
              </form>
            </section>
            <form onSubmit={(e) => { e.preventDefault(); book("give"); }} className={`${card} space-y-3`}>
              <h2 className="font-bold">Add or use points</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>Country<CountrySelect value={code} onChange={setCode} countries={countries} className={field} /></label>
                <label className={label}>Phone number<input inputMode="tel" value={give.phone} onChange={(e) => setGive({ ...give, phone: e.target.value })} placeholder="98765 43210" className={field} /></label>
                <label className={label}>Points<input inputMode="numeric" value={give.points} onChange={(e) => setGive({ ...give, points: e.target.value.replace(/\D/g, "") })} className={field} /></label>
                <label className={label}>Name (if you like)<input value={give.name} maxLength={100} onChange={(e) => setGive({ ...give, name: e.target.value })} className={field} /></label>
              </div>
              <label className={label}>Note (if you like)<input value={give.note} maxLength={200} onChange={(e) => setGive({ ...give, note: e.target.value })} placeholder="Bought in the shop" className={field} /></label>
              <div className="flex flex-wrap gap-2 pt-1">
                <button disabled={!!busy || !give.phone.trim() || !Number(give.points)} className={mainBtn}>{busy === "give" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={15} />} Add points</button>
                <button type="button" onClick={() => book("use")} disabled={!!busy || !give.phone.trim() || !Number(give.points)} className={plainBtn}>{busy === "use" ? <Loader2 size={14} className="animate-spin" /> : <Minus size={15} />} Use points</button>
              </div>
            </form>
          </div>
          <section className={card}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">Customers</h2><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search name or number" aria-label="Search customers" className={`${field} !mt-0 sm:!w-72`} /></div>
            {!data.members.length && <p className="py-8 text-center text-sm text-slate-600">{q ? "No customer found." : "No customer has points yet."}</p>}
            <ul className="divide-y divide-slate-100">
              {data.members.map((m) => (
                <li key={m._id} className="py-2">
                  <button onClick={() => setOpen(open === m.phone ? "" : m.phone)} aria-expanded={open === m.phone} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{m.name || `+${m.phone}`}</span>{m.name && <span className="text-xs text-slate-600">+{m.phone}</span>}</span>
                    <span className="text-right"><b className="block">{n(m.points)}</b><span className="text-xs text-slate-600">{rupees(m.points * data.settings.pointValue)}</span></span>
                    <ChevronDown size={16} className={`text-slate-500 transition-transform ${open === m.phone ? "rotate-180" : ""}`} />
                  </button>
                  {open === m.phone && <div className="mt-2 space-y-2"><History phone={m.phone} version={version} /><button onClick={() => { setCode(countries.map((c) => c.code).filter((c) => m.phone.startsWith(c)).sort((a, b) => b.length - a.length)[0] || code); setGive({ phone: `+${m.phone}`, name: "", points: "", note: "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={`${plainBtn} !py-2`}>Add or use points</button></div>}
                </li>
              ))}
            </ul>
            {data.pages > 1 && <div className="mt-3 flex items-center justify-center gap-3 text-sm"><button disabled={page <= 1} onClick={() => setPage(page - 1)} className={`${plainBtn} !py-1.5`}>Back</button>{page} of {data.pages}<button disabled={page >= data.pages} onClick={() => setPage(page + 1)} className={`${plainBtn} !py-1.5`}>Next</button></div>}
          </section>
        </>
      )}
    </Shell>
  );
}
