"use client";
/** Admin Panel → REST API → API keys: make a key for a customer, its guide as a PDF, turn keys off, restore or delete them. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, FileText, Loader2, Mail, Plus, Search, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import PasswordInput from "@/components/ui/PasswordInput";
import EmailKey from "@/components/admin/EmailKey";
import ShowKey from "@/components/ui/ShowKey";
import { PLAIN_GROUPS } from "@/lib/rest-api";

type Key = { id: string; userId: string; user: string; email: string; name: string; prefix: string; groups: string[]; customers: boolean; hasSecret: boolean; canShow: boolean; off: boolean; createdAt: string; lastUsedAt: string | null; ok: number; failed: number };
type Customer = { id: string; name: string; email: string; allowed: boolean; /** Not a customer or user of someone else */ mayHave: boolean; customers: number };
const API = "/api/admin/api-keys", MOST = 50, PART = 50;
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function ApiKeysPanel() {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const [busy, setBusy] = useState("");
  /** The key whose email form is open */
  const [mailing, setMailing] = useState("");
  const [shown, setShown] = useState(PART);

  const load = useCallback(() => call<{ success: boolean; keys: Key[] }>(API).then((d) => setKeys(d.keys)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const pdf = async (ids: string[]) => {
    setBusy(ids.length > 1 ? "many" : ids[0]); setError("");
    try {
      const r = await fetch(`${API}/pdf?ids=${ids.join(",")}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "The PDF could not be made. Try again.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") || "")?.[1] || "api-guide.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  const change = async (k: Key, what: "off" | "restore" | "delete") => {
    if (what === "off" && !window.confirm(`Turn off "${k.name}" of ${k.user}? Their software stops working with it at once. You can restore it later.`)) return;
    if (what === "delete" && !window.confirm(`Delete "${k.name}" of ${k.user} for ever? This can't be undone. Its calls stay in the report.`)) return;
    setBusy(k.id); setError("");
    try {
      if (what === "restore") await call(API, "PATCH", { id: k.id });
      else await call(`${API}?id=${k.id}${what === "delete" ? "&forever=1" : ""}`, "DELETE");
      // So that Restore and Delete are seen next to it
      if (what === "off") { setPicked((p) => p.filter((x) => x !== k.id)); setShowOff(true); }
      await load();
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };

  if (!keys) return error ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : <div role="status" aria-label="Loading the keys" className="flex justify-center py-16"><Loader2 className="animate-spin text-slate-400" /></div>;
  const word = q.trim().toLowerCase();
  const found = keys.filter((k) => (showOff || !k.off) && (!word || `${k.user} ${k.email} ${k.name} ${k.prefix}`.toLowerCase().includes(word)));
  const usable = found.filter((k) => !k.off).slice(0, MOST).map((k) => k.id);
  const allPicked = usable.length > 0 && usable.every((id) => picked.includes(id));

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {making ? <NewKey onClose={() => setMaking(false)} onMade={load} pdf={pdf} busy={busy} /> : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setMaking(true)} className={mainBtn}><Plus size={16} /> Create API key</button>
          <label className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input aria-label="Search keys" value={q} onChange={(e) => { setQ(e.target.value); setShown(PART); }} placeholder="Search a customer or a key" className={`${field} !mt-0 !py-2.5 !pl-9`} />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Also show keys that are off</label>
        </div>
      )}
      {!found.length ? <p className={`${card} py-12 text-center text-sm text-slate-600`}>{keys.length ? "No key found." : "No API keys yet. Create the first one."}</p> : (
        <div className={`${card} !p-0`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={allPicked} disabled={!usable.length} onChange={() => setPicked(allPicked ? [] : usable)} className="h-4 w-4 accent-emerald-600" /> Choose all{usable.length === MOST ? ` (first ${MOST})` : ""}</label>
            <button type="button" disabled={!picked.length || picked.length > MOST || !!busy} onClick={() => pdf(picked)} className={plainBtn}>{busy === "many" ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Download PDFs ({picked.length})</button>
          </div>
          <ul className="divide-y divide-slate-100">
            {found.slice(0, shown).map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
                <input type="checkbox" aria-label={`Choose ${k.name} of ${k.user}`} disabled={k.off} checked={picked.includes(k.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, k.id] : picked.filter((x) => x !== k.id))} className="h-4 w-4 accent-emerald-600" />
                <div className="min-w-[200px] flex-1">
                  <p className="font-semibold text-slate-900">{k.user}{k.off && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">Off</span>}</p>
                  <p className="text-sm text-slate-700">{k.name}</p>
                  <ShowKey api={API} id={k.id} prefix={k.prefix} canShow={k.canShow && !k.off} />
                  <p className="mt-0.5 text-xs text-slate-600">{k.groups.length ? k.groups.join(", ") : "All functions"}{k.customers && ". Can have its own customers"}</p>
                  <p className="text-xs text-slate-600">Works from every IP address (0.0.0.0/0)</p>
                </div>
                <div className="text-xs text-slate-600"><p>Made {day(k.createdAt)}</p><p>{k.lastUsedAt ? `Last used ${day(k.lastUsedAt)}` : "Not used yet"}</p></div>
                <Link href={`/admin/api-report?key=${k.id}`} className="text-sm underline-offset-2 hover:underline"><span className="font-semibold text-emerald-700">{k.ok} worked</span>, <span className={`font-semibold ${k.failed ? "text-red-700" : "text-slate-600"}`}>{k.failed} failed</span></Link>
                {k.off ? <div className="flex gap-2">
                  <button type="button" disabled={!!busy} onClick={() => change(k, "restore")} className={`${plainBtn} !px-3 !py-2`}>{busy === k.id && <Loader2 size={15} className="animate-spin" />} Restore</button>
                  <button type="button" disabled={!!busy} onClick={() => change(k, "delete")} className={`${plainBtn} !px-3 !py-2 !text-red-700`}>Delete</button>
                </div> : <div className="flex gap-2">
                  <button type="button" disabled={!!busy} onClick={() => pdf([k.id])} title={k.hasSecret ? "The guide with the token in it" : "This is an older key, so the full token is not in the PDF"} className={`${plainBtn} !px-3 !py-2`}>{busy === k.id ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />} PDF</button>
                  <button type="button" disabled={!!busy || !k.hasSecret} aria-expanded={mailing === k.id} onClick={() => setMailing(mailing === k.id ? "" : k.id)} title={k.hasSecret ? "Send the token and the guide by email" : "This is an older key, so its token can't be sent"} className={`${plainBtn} !px-3 !py-2`}><Mail size={15} /> Email</button>
                  <button type="button" disabled={!!busy} onClick={() => change(k, "off")} className={`${plainBtn} !px-3 !py-2 !text-red-700`}>Turn off</button>
                </div>}
                {mailing === k.id && !k.off && <EmailKey api={API} id={k.id} email={k.email} onClose={() => setMailing("")} />}
              </li>
            ))}
          </ul>
          {found.length > shown && <button type="button" onClick={() => setShown(shown + PART)} className="w-full border-t border-slate-100 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">Show more ({found.length - shown})</button>}
        </div>
      )}
      <p className="text-xs text-slate-600">The full token is in the PDF, and the PDF asks for no password, so keep it safe. Older keys were saved without the full token: they can&apos;t be shown, and their PDF only has how the token starts.</p>
    </div>
  );
}

function NewKey({ onClose, onMade, pdf, busy }: { onClose: () => void; onMade: () => void; pdf: (ids: string[]) => void; busy: string }) {
  const [text, setText] = useState("");
  const [list, setList] = useState<Customer[]>([]);
  const [who, setWho] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  /** Someone who does not use AllChat */
  const [outside, setOutside] = useState(false);
  const [out, setOut] = useState("");
  const [some, setSome] = useState(false);
  const [groups, setGroups] = useState<string[]>([]);
  const [allow, setAllow] = useState(false);
  /** Their own dashboard with their own customers */
  const [own, setOwn] = useState(false);
  const [most, setMost] = useState("50");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<{ key: string; id: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [mailing, setMailing] = useState(false);

  useEffect(() => {
    if (who || text.trim().length < 2) return;
    let old = false;
    const t = setTimeout(() => call<{ success: boolean; users: Customer[] }>(`${API}?find=${encodeURIComponent(text)}`).then((d) => { if (!old) setList(d.users); }).catch((e) => setError(e.message)), 300);
    return () => { old = true; clearTimeout(t); };
  }, [text, who]);

  const mayHave = outside || !who || who.mayHave;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError("");
    try {
      const d = await call<{ success: boolean; key: string; id: string }>(API, "POST", { ...(outside ? { outside: { name: out } } : { userId: who?.id, allow }), name, password, groups: some ? groups : [], ...(own && mayHave ? { customers: Number(most) } : {}) });
      setMade({ key: d.key, id: d.id }); onMade();
    } catch (x) { setError((x as Error).message); }
    setSaving(false);
  };

  if (made) return (
    <div className={`${card} space-y-3`}>
      <h2 className="text-lg font-bold text-slate-900">The key for {outside ? out : who?.name || who?.email} is ready</h2>
      <code className="block break-all rounded-xl bg-slate-900 p-4 text-sm text-slate-100">{made.key}</code>
      <p className="text-sm text-slate-600">Give it only to this customer. The PDF has the token and the full guide. To see the token again later, click the eye in the list and type its password.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => pdf([made.id])} className={mainBtn}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Download PDF</button>
        <button type="button" onClick={() => navigator.clipboard.writeText(made.key).then(() => setCopied(true)).catch(() => {})} className={plainBtn}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy token"}</button>
        <button type="button" aria-expanded={mailing} onClick={() => setMailing(!mailing)} className={plainBtn}><Mail size={16} /> Send by email</button>
        <button type="button" onClick={onClose} className={plainBtn}>Close</button>
      </div>
      {mailing && <EmailKey api={API} id={made.id} email={outside ? "" : who?.email || ""} onClose={() => setMailing(false)} />}
    </div>
  );
  return (
    <form onSubmit={save} className={`${card} space-y-4`}>
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Create API key</h2><button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"><X size={18} /></button></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <fieldset>
        <legend className={label}>Who is the key for</legend>
        <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-800">
          <label className="flex items-center gap-2"><input type="radio" name="who" checked={!outside} onChange={() => setOutside(false)} className="accent-emerald-600" /> An AllChat customer</label>
          <label className="flex items-center gap-2"><input type="radio" name="who" checked={outside} onChange={() => setOutside(true)} className="accent-emerald-600" /> Someone else</label>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {outside ? <label className={label}>Name of the person or company<input value={out} required maxLength={80} autoComplete="off" onChange={(e) => setOut(e.target.value)} className={field} /><span className="mt-1.5 block text-xs font-normal text-slate-600">Nothing else is needed. They connect their WhatsApp number themselves with Meta; the PDF shows how. They show under Users, so you can set their balance and limits there.</span></label> : <div>
          <label className={label}>Customer
            <input value={who ? who.name || who.email : text} onChange={(e) => { setWho(null); setAllow(false); setText(e.target.value); }} placeholder="Type a name or email" className={field} />
          </label>
          {!who && text.trim().length > 1 && <ul className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200">
            {list.map((u) => <li key={u.id}><button type="button" onClick={() => { setWho(u); if (u.customers) setMost(String(u.customers)); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"><span className="font-semibold text-slate-900">{u.name || u.email}</span><span className="block text-xs text-slate-600">{u.email}</span></button></li>)}
            {!list.length && <li className="px-3 py-2 text-sm text-slate-600">No customer found.</li>}
          </ul>}
        </div>}
        <label className={label}>Name of the key<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="For example Website" className={field} /></label>
        <label className={label}>Password to see the key later (at least 8 characters)<PasswordInput value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} className={field} /></label>
      </div>
      {!outside && who && !who.allowed && <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-slate-800"><input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /> The REST API is hidden for this customer. Open it for them, so the key works.</label>}
      <fieldset>
        <legend className={label}>What the key may do</legend>
        <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-800">
          <label className="flex items-center gap-2"><input type="radio" name="scope" checked={!some} onChange={() => setSome(false)} className="accent-emerald-600" /> All functions</label>
          <label className="flex items-center gap-2"><input type="radio" name="scope" checked={some} onChange={() => setSome(true)} className="accent-emerald-600" /> Only some functions</label>
        </div>
        {some && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {PLAIN_GROUPS.map((g) => <label key={g.title} className="flex items-center gap-2 text-sm text-slate-800"><input type="checkbox" checked={groups.includes(g.title)} onChange={(e) => setGroups(e.target.checked ? [...groups, g.title] : groups.filter((x) => x !== g.title))} className="h-4 w-4 accent-emerald-600" /> {g.title}</label>)}
        </div>}
      </fieldset>
      <div className="rounded-xl border border-slate-200 p-4">
        <label className="flex items-start gap-3 text-sm text-slate-800"><input type="checkbox" checked={own && mayHave} disabled={!mayHave} onChange={(e) => setOwn(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span><span className="block font-semibold text-slate-900">They can add their own customers</span>{mayHave ? "For a full dashboard of their own: add customers, connect their numbers, give balance and limits, and do everything for each one." : "Not possible here, because this account belongs to a reseller or to a main account."}</span></label>
        {own && mayHave && <div className="mt-3 pl-7">
          <label className={label}>How many customers at most<input type="number" min={1} max={100000} required value={most} onChange={(e) => setMost(e.target.value)} className={`${field} max-w-[200px]`} /></label>
          <p className="mt-2 text-xs text-slate-600">The account becomes a reseller: it pays you in advance, and what its customers get is taken from its balance. It can&apos;t buy a plan by itself any more, so set its balance, prices and limits under Users.</p>
        </div>}
      </div>
      <button type="submit" disabled={saving || password.length < 8 || (outside ? !out.trim() : !who || (!who.allowed && !allow)) || (some && !groups.length)} className={mainBtn}>{saving && <Loader2 size={16} className="animate-spin" />} Create key</button>
    </form>
  );
}
