"use client";

/** Admin Panel → Coupons: make, change and stop discount codes, and see who used them. */
import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "react-toastify";
import { inr } from "@/components/pay";
import { cleanCode, discountOn } from "@/lib/coupon-math";

type Coupon = { id: string; code: string; percent: number; most: number; plans: string[]; balance: boolean; every: boolean; once: boolean; maxUses: number; on: boolean; endsOn: string; ended: boolean; used: number; saved: number };
type Data = { coupons: Coupon[]; plans: { id: string; name: string }[] };
type Use = { id: string; name: string; what: string; saved: number; paid: boolean; at: string };
type Form = { id: string; code: string; percent: string; most: string; plans: string[]; balance: boolean; every: boolean; once: boolean; maxUses: string; endsOn: string; on: boolean };

const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
const label = "block text-sm font-semibold text-slate-700", tick = "mt-0.5 h-4 w-4 shrink-0 accent-emerald-600", small = "mt-1 block text-xs font-normal text-slate-500";
const EMPTY: Form = { id: "", code: "", percent: "10", most: "", plans: ["basic", "growth", "pro"], balance: false, every: false, once: true, maxUses: "", endsOn: "", on: true };
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

async function api(method: string, body?: unknown, query = "") {
  const d = await (await fetch(`/api/admin/coupons${query}`, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  if (!d.success) throw new Error(d.message || "Something went wrong. Please try again.");
  return d;
}

function CouponForm({ start, plans, onSaved, onClose }: { start: Form; plans: Data["plans"]; onSaved: (d: Data) => void; onClose: () => void }) {
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (x: Partial<Form>) => setF((o) => ({ ...o, ...x }));
  const number = (k: "percent" | "most" | "maxUses", max: number) => ({ inputMode: "numeric" as const, value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.target.value.replace(/\D/g, "").slice(0, max) }), className: box });
  const off = discountOn(1000, { percent: Number(f.percent) || 0, most: Number(f.most) || 0 });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onSaved(await api("POST", { ...f, id: f.id || undefined }));
      toast.success(`Coupon ${f.code} saved`);
      onClose();
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">{f.id ? `Change ${start.code}` : "New coupon"}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className={label}>Code<input autoFocus value={f.code} onChange={(e) => set({ code: cleanCode(e.target.value) })} placeholder="WELCOME10" autoComplete="off" className={`${box} font-bold uppercase`} /></label>
        <label className={label}>Discount in %<input {...number("percent", 2)} /></label>
        <label className={label}>Biggest discount in ₹ (optional)<input {...number("most", 7)} placeholder="No limit" /></label>
      </div>
      <fieldset className="mt-5">
        <legend className={label}>What does it work for?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {[...plans.map((p) => ({ key: p.id, name: `${p.name} plan`, on: f.plans.includes(p.id), change: (on: boolean) => set({ plans: on ? [...f.plans, p.id] : f.plans.filter((x) => x !== p.id) }) })), { key: "balance", name: "Adding balance", on: f.balance, change: (on: boolean) => set({ balance: on }) }].map((x) => (
            <label key={x.key} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold ${x.on ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-700 hover:border-slate-300"}`}><input type="checkbox" checked={x.on} onChange={(e) => x.change(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> {x.name}</label>
          ))}
        </div>
        {f.balance && off > 0 && <p className="mt-2 text-sm text-slate-600">Example: a client adds ₹1,000 balance, pays {inr(1000 - off)} + GST, and still gets the full ₹1,000. You pay for the difference.</p>}
      </fieldset>
      {f.plans.length > 0 && (
        <fieldset className="mt-5">
          <legend className={label}>When auto-pay renews the plan</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {[{ v: false, t: "Only the first payment", s: "Renewals cost the normal price. Does not work for the free trial on the signup page, because nothing is paid that day." }, { v: true, t: "Every payment", s: "The discount stays as long as auto-pay is on. Also works for the free trial on the signup page." }].map((x) => (
              <label key={x.t} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-sm font-semibold ${f.every === x.v ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700"}`}><input type="radio" name="every" checked={f.every === x.v} onChange={() => set({ every: x.v })} className={tick} /><span>{x.t}<span className={small}>{x.s}</span></span></label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <label className={label}>Last day (optional)<input type="date" value={f.endsOn} onChange={(e) => set({ endsOn: e.target.value })} className={box} /></label>
        <label className={label}>How many times in all (optional)<input {...number("maxUses", 7)} placeholder="No limit" /></label>
        <label className="flex items-start gap-2.5 text-sm font-semibold text-slate-700 sm:mt-8"><input type="checkbox" checked={f.once} onChange={(e) => set({ once: e.target.checked })} className={tick} /> Each client can use it only once</label>
      </div>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-600">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <button disabled={busy || !f.code || !f.percent} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500">{busy && <Loader2 size={15} className="animate-spin" />} Save coupon</button>
        <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
      </div>
    </form>
  );
}

function Uses({ id }: { id: string }) {
  const [list, setList] = useState<Use[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    api("GET", undefined, `?uses=${id}`).then((d) => on && setList(d.uses)).catch((e) => on && setError(e.message));
    return () => { on = false; };
  }, [id]);
  if (error) return <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>;
  if (!list) return <Loader2 size={18} className="mt-3 animate-spin text-emerald-600" />;
  if (!list.length) return <p className="mt-3 text-sm text-slate-500">Nobody has used it yet.</p>;
  return (
    <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
      {list.map((u) => <li key={u.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span><b className="text-slate-900">{u.name}</b> <span className="text-slate-500">{u.what === "balance" ? "Balance" : `${u.what} plan`} · {day(u.at)}</span></span><span className="tabular-nums text-slate-700">{u.paid ? `${inr(u.saved)} off` : "Not paid yet"}</span></li>)}
    </ul>
  );
}

export default function CouponsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [shown, setShown] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => api("GET").then(setD).catch((e) => setError(e.message || "Could not load the coupons. Please reload this page.")), []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  if (!d) return error ? <p role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p> : <Loader2 className="mx-auto mt-16 animate-spin text-emerald-600" />;
  const act = async (id: string, run: () => Promise<Data>) => {
    setBusy(id);
    try { setD(await run()); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const worksFor = (c: Coupon) => [...d.plans.filter((p) => c.plans.includes(p.id)).map((p) => p.name), ...(c.balance ? ["Adding balance"] : [])].join(", ");
  const button = "flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="space-y-5">
      {form ? <CouponForm key={form.id || "new"} start={form} plans={d.plans} onSaved={setD} onClose={() => setForm(null)} /> : (
        <button type="button" onClick={() => setForm(EMPTY)} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"><Plus size={16} /> New coupon</button>
      )}
      {!d.coupons.length && !form && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">No coupons yet. Make one, for example WELCOME10 for 10% off, and give the code to your clients.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {d.coupons.map((c) => {
          const full = c.maxUses > 0 && c.used >= c.maxUses, live = c.on && !c.ended && !full;
          return (
            <section key={c.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={() => navigator.clipboard.writeText(c.code).then(() => toast.success("Code copied"), () => toast.error("Could not copy"))} aria-label={`Copy ${c.code}`} className="flex items-center gap-2 rounded-lg border border-dashed border-emerald-400 bg-emerald-50 px-3 py-1.5 font-bold tracking-wide text-emerald-800">{c.code} <Copy size={14} /></button>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${live ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{live ? "Works" : c.ended ? "Ended" : full ? "Used up" : "Off"}</span>
              </div>
              <p className="mt-3 text-lg font-bold text-slate-900">{c.percent}% off{c.most ? `, up to ${inr(c.most)}` : ""}</p>
              <p className="mt-1 text-sm text-slate-600">For: {worksFor(c)}{c.plans.length ? ` · ${c.every ? "every payment" : "first payment"}` : ""}</p>
              <p className="mt-0.5 text-sm text-slate-600">{c.once ? "Once per client" : "Many times per client"} · {c.endsOn ? `until ${day(c.endsOn)}` : "no last day"}</p>
              <p className="mt-0.5 text-sm text-slate-600">Used {c.used}{c.maxUses ? ` of ${c.maxUses}` : ""} {c.used === 1 && !c.maxUses ? "time" : "times"} · {inr(c.saved)} given</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={!!busy} onClick={() => act(c.id, () => api("POST", { id: c.id, on: !c.on }))} className={button}>{busy === c.id && <Loader2 size={13} className="animate-spin" />}{c.on ? "Turn off" : "Turn on"}</button>
                <button type="button" onClick={() => { setForm({ id: c.id, code: c.code, percent: String(c.percent), most: c.most ? String(c.most) : "", plans: c.plans, balance: c.balance, every: c.every, once: c.once, maxUses: c.maxUses ? String(c.maxUses) : "", endsOn: c.endsOn, on: c.on }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={button}><Pencil size={13} /> Change</button>
                <button type="button" aria-expanded={shown === c.id} onClick={() => setShown(shown === c.id ? "" : c.id)} className={button}><Users size={13} /> Who used it</button>
                <button type="button" disabled={!!busy} onClick={() => window.confirm(`Delete the coupon ${c.code}? Payments made with it stay as they are.`) && act(c.id, () => api("DELETE", undefined, `?id=${c.id}`))} className={`${button} !text-red-600`}><Trash2 size={13} /> Delete</button>
              </div>
              {shown === c.id && <Uses id={c.id} />}
            </section>
          );
        })}
      </div>
    </div>
  );
}
