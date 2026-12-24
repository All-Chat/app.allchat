"use client";

/** Admin Panel → Plans: price and contents of each yearly plan, and whose plan ends soon. */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { type Plan, PLAN_FEATURES, type SignupRules } from "@/lib/plan-features";

type Data = { plans: Plan[]; rules: SignupRules; ready: { razorpay: boolean; seller: boolean }; users: Record<string, number>; soon: { id: string; name: string; plan: string; expiry: string }[] };
type Form = Omit<Plan, "points" | "price" | "price3" | "price6" | "logins" | "numbers" | "workflows" | "tags"> & { points: string; price: string; price3: string; price6: string; logins: string; numbers: string; workflows: string; tags: string };

const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-400";
const label = "block text-sm font-semibold text-slate-700";
const tick = "h-4 w-4 shrink-0 accent-emerald-600";
const toForm = (p: Plan): Form => ({ ...p, points: p.points.join("\n"), price: String(p.price), price3: p.price3 ? String(p.price3) : "", price6: p.price6 ? String(p.price6) : "", logins: String(p.logins), numbers: String(p.numbers), workflows: String(p.workflows), tags: String(p.tags) });

function PlanForm({ plan, users, onSaved }: { plan: Plan; users: number; onSaved: (p: Plan) => void }) {
  const [f, setF] = useState<Form>(() => toForm(plan));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof Form, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const changed = JSON.stringify(f) !== JSON.stringify(toForm(plan));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/admin/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: { ...f, points: f.points.split("\n") } }) })).json();
      if (!d.success) throw new Error(d.message || "Could not save. Please try again.");
      setF(toForm(d.plan));
      onSaved(d.plan);
      toast.success(`${d.plan.name} plan saved`);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  const number = (k: "price" | "logins" | "numbers", text: string) => (
    <label className={label}>{text}<input inputMode="numeric" value={f[k]} onChange={(e) => set(k, e.target.value.replace(/\D/g, "").slice(0, 6))} className={box} /></label>
  );
  const many = (k: "workflows" | "tags", text: string) => (
    <div>
      <label className={label}>{text}<input inputMode="numeric" disabled={f[k] === "-1"} value={f[k] === "-1" ? "" : f[k]} onChange={(e) => set(k, e.target.value.replace(/\D/g, "").slice(0, 5))} className={box} /></label>
      <label className="mt-1.5 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={f[k] === "-1"} onChange={(e) => set(k, e.target.checked ? "-1" : "5")} className={tick} /> No limit</label>
    </div>
  );
  return (
    <form onSubmit={save} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{plan.name}</h2>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{users} {users === 1 ? "client has" : "clients have"} it</span>
      </div>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Name<input value={f.name} maxLength={30} onChange={(e) => set("name", e.target.value)} className={box} /></label>
          {number("price", "Price a year, ₹")}
          <label className={label}>3 months, ₹<input inputMode="numeric" value={f.price3} placeholder={f.price ? String(Math.round(Number(f.price) / 4)) : ""} onChange={(e) => set("price3", e.target.value.replace(/\D/g, "").slice(0, 6))} className={box} /></label>
          <label className={label}>6 months, ₹<input inputMode="numeric" value={f.price6} placeholder={f.price ? String(Math.round(Number(f.price) / 2)) : ""} onChange={(e) => set("price6", e.target.value.replace(/\D/g, "").slice(0, 6))} className={box} /></label>
        </div>
        <p className="!mt-1.5 text-xs text-slate-500">Leave 3 and 6 months empty to charge the same price a month as the yearly plan.</p>
        <label className={label}>Short line<input value={f.line} maxLength={80} onChange={(e) => set("line", e.target.value)} className={box} /></label>
        <label className={label}>Label on the card (optional)<input value={f.badge} maxLength={20} placeholder="Best to start" onChange={(e) => set("badge", e.target.value)} className={box} /></label>
        <label className={label}>What the client reads, one on each line<textarea value={f.points} rows={7} onChange={(e) => set("points", e.target.value)} className={`${box} leading-relaxed`} /></label>
        <div className="border-t border-slate-100 pt-4">
          <p className="font-bold text-slate-900">What they really get</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {number("logins", "Logins, with the owner")}
            {number("numbers", "WhatsApp numbers")}
            {many("workflows", "Workflows")}
            {many("tags", "Tags")}
          </div>
          <p className="mt-4 text-sm font-semibold text-slate-700">Open pages and features</p>
          <div className="mt-2 grid grid-cols-1 gap-x-3 gap-y-2 min-[420px]:grid-cols-2">
            {PLAN_FEATURES.map((x) => (
              <label key={x.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={f.features.includes(x.id)} onChange={(e) => set("features", e.target.checked ? [...f.features, x.id] : f.features.filter((y) => y !== x.id))} className={tick} /> {x.label}
              </label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 border-t border-slate-100 pt-4 text-sm font-semibold text-slate-700"><input type="checkbox" checked={f.on} onChange={(e) => set("on", e.target.checked)} className={tick} /> Sell this plan</label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      <button disabled={busy || !changed} className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500">{busy && <Loader2 size={15} className="animate-spin" />} Save {plan.name}</button>
    </form>
  );
}

/** Shortest plan, and the free demo for new signups */
function RulesForm({ rules }: { rules: SignupRules }) {
  const [saved, setSaved] = useState(rules);
  const [f, setF] = useState<Record<string, string | boolean>>(() => Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = Object.entries(saved).some(([k, v]) => String(v) !== String(f[k]));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/admin/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: f }) })).json();
      if (!d.success) throw new Error(d.message || "Could not save. Please try again.");
      setSaved(d.rules);
      toast.success("Saved");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-2">
      <div>
        <h2 className="font-bold text-slate-900">Shortest plan</h2>
        <p className="mt-0.5 text-sm text-slate-500">Clients can&apos;t buy or renew for less time than this. You can set another one for a single client, on their Plan page.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[["3", "3 months"], ["6", "6 months"], ["12", "1 year"]].map(([m, text]) => <button key={m} type="button" aria-pressed={f.minMonths === m} onClick={() => setF({ ...f, minMonths: m })} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${f.minMonths === m ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>{text}</button>)}
        </div>
        <p className="mt-3 text-sm text-slate-500">Clients will see: {["3", "6", "12"].filter((m) => Number(m) >= Number(f.minMonths)).map((m) => (m === "12" ? "1 year" : `${m} months`)).join(", ")}.</p>
      </div>
      <div>
        <h2 className="font-bold text-slate-900">Signup page and free trial</h2>
        <p className="mt-0.5 text-sm text-slate-500">They choose a plan first. In the free days they see every page, but can only use what Basic has. Messages are paid from the balance they add.</p>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={!!f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} className={tick} /> People can sign up themselves</label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className={label}>Days free<input inputMode="numeric" value={String(f.days)} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, "").slice(0, 2) })} className={box} /></label>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={!!f.autopay} onChange={(e) => setF({ ...f, autopay: e.target.checked })} className={`${tick} mt-0.5`} /><span>Auto-pay for every plan<span className="mt-0.5 block font-normal text-slate-500">New signups add a card or UPI app before the trial starts, and plans renew by themselves. Clients can turn it off again. Above ₹15,000 with GST only cards work, and the bank asks the client to approve each payment.</span></span></label>
      </div>
      <div className="lg:col-span-2">
        {error && <p role="alert" className="mb-3 text-sm font-medium text-red-600">{error}</p>}
        <button disabled={busy || !changed} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500">{busy && <Loader2 size={15} className="animate-spin" />} Save</button>
      </div>
    </form>
  );
}

export default function PlansPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const x = await (await fetch("/api/admin/plans", { cache: "no-store" })).json();
      if (!x.success) throw new Error(x.message);
      setD(x);
    } catch (e) {
      setError((e as Error).message || "Could not load the plans. Please reload this page.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  if (!d) return error ? <p role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p> : <Loader2 className="mx-auto mt-16 animate-spin text-emerald-600" />;
  return (
    <div className="space-y-5">
      {(!d.ready.razorpay || !d.ready.seller) && (
        <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <span>Clients can&apos;t pay yet. {!d.ready.seller ? <>Fill in your company details in <Link href="/admin/bills" className="font-bold underline">Bills</Link> first.</> : "The Razorpay keys are missing on the server."}</span>
        </p>
      )}
      <RulesForm rules={d.rules} />
      <p className="text-sm text-slate-600">GST is added on top of the price. Changes count for people who buy the plan from now on. Clients who already have it keep what they have.</p>
      <div className="grid gap-5 xl:grid-cols-3">
        {d.plans.map((p) => <PlanForm key={p.id} plan={p} users={d.users[p.id] || 0} onSaved={(n) => setD((x) => x && { ...x, plans: x.plans.map((y) => (y.id === n.id ? n : y)) })} />)}
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-bold text-slate-900">Ending in the next 30 days</h2>
        {!d.soon.length ? <p className="mt-2 text-sm text-slate-500">No plan ends soon.</p> : (
          <ul className="mt-2 divide-y divide-slate-100">
            {d.soon.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="font-semibold text-slate-900">{u.name}{u.plan && <span className="ml-2 font-normal text-slate-500">{u.plan}</span>}</span>
                <span className="tabular-nums text-slate-600">{new Date(u.expiry).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
