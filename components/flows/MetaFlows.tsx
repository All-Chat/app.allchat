"use client";

/** Flows as in Meta's WhatsApp Manager: make them, publish them, read the answers (app/api/flows). */
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, ExternalLink, Loader2, PanelsTopLeft, Pencil, Plus, Trash2, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { downloadAnswers, when, type AnswerRow as Row } from "@/components/flows/answers-file";
import FlowPreview from "@/components/flows/FlowPreview";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import { cleanScreens, FLOW_CATEGORIES, FLOW_STARTS, hasOptions, isWords, ITEM_KINDS, MOST_ITEMS, MOST_OPTIONS, MOST_SCREENS, NAME_LETTERS, type FlowItem, type FlowScreen, type ItemKind } from "@/lib/meta-flows";

const API = "/api/flows";
type Flow = { id: string; name: string; status: string; categories: string[]; mistake: string; screens: FlowScreen[] | null; thanks: string; answers: number };
type Draft = { id: string; name: string; categories: string[]; screens: FlowScreen[]; thanks: string; start: string };
const STATUS: Record<string, [string, string]> = {
  DRAFT: ["Draft", "bg-slate-100 text-slate-700"], PUBLISHED: ["Published", "bg-emerald-50 text-emerald-800"], DEPRECATED: ["Stopped", "bg-slate-100 text-slate-600"],
  BLOCKED: ["Blocked by Meta", "bg-red-50 text-red-700"], THROTTLED: ["Slowed down by Meta", "bg-amber-50 text-amber-800"],
};
const THANKS = "Thank you! We have got your answers.";
const fresh = (): Draft => ({ id: "", name: "", categories: [FLOW_STARTS[0].category], screens: structuredClone(FLOW_STARTS[0].screens), thanks: THANKS, start: FLOW_STARTS[0].id });
const small = "rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30";
const alertBox = "rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700";

function ItemEditor({ item, at, first, last, onChange, onMove, onRemove }: { item: FlowItem; at: number; first: boolean; last: boolean; onChange: (x: FlowItem) => void; onMove: (by: number) => void; onRemove: () => void }) {
  const kind = ITEM_KINDS.find((k) => k.id === item.kind)!, id = `item-${at}`;
  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="min-w-0 flex-1 truncate text-xs font-bold text-slate-700">{kind.label}</label>
        <button type="button" disabled={first} onClick={() => onMove(-1)} aria-label={`Move "${kind.label}" up`} className={small}><ArrowUp size={14} /></button>
        <button type="button" disabled={last} onClick={() => onMove(1)} aria-label={`Move "${kind.label}" down`} className={small}><ArrowDown size={14} /></button>
        <button type="button" onClick={onRemove} aria-label={`Remove "${kind.label}"`} className={small}><Trash2 size={14} /></button>
      </div>
      {item.kind === "body" || item.kind === "optin" ? <textarea id={id} rows={2} maxLength={kind.most} className={field} value={item.text} onChange={(e) => onChange({ ...item, text: e.target.value })} />
        : <input id={id} maxLength={kind.most} className={field} placeholder={isWords(item.kind) ? "" : "Your question"} value={item.text} onChange={(e) => onChange({ ...item, text: e.target.value })} />}
      {hasOptions(item.kind) && (
        <div className="mt-2 space-y-1.5">
          {(item.options || []).map((o, i) => (
            <div key={i} className="flex items-center gap-1">
              <input aria-label={`Choice ${i + 1}`} maxLength={30} className={`${field} !mt-0`} placeholder={`Choice ${i + 1}`} value={o} onChange={(e) => onChange({ ...item, options: item.options!.map((x, k) => (k === i ? e.target.value : x)) })} />
              <button type="button" disabled={item.options!.length <= 2} onClick={() => onChange({ ...item, options: item.options!.filter((_, k) => k !== i) })} aria-label={`Remove choice ${i + 1}`} className={small}><X size={14} /></button>
            </div>
          ))}
          {(item.options?.length || 0) < MOST_OPTIONS && <button type="button" onClick={() => onChange({ ...item, options: [...(item.options || []), ""] })} className="text-xs font-bold text-emerald-700 hover:underline">Add a choice</button>}
        </div>
      )}
      {!isWords(item.kind) && <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={!!item.required} onChange={(e) => onChange({ ...item, required: e.target.checked })} className="h-4 w-4 accent-emerald-600" /> Must be answered</label>}
    </li>
  );
}

function Editor({ first, onClose, onSaved }: { first: Draft; onClose: () => void; onSaved: (message: string) => void }) {
  const [d, setD] = useState(first);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const change = (next: Partial<Draft>) => { setTouched(true); setD({ ...d, ...next }); };
  const screen = d.screens[at];
  const setScreen = (s: Partial<FlowScreen>) => change({ screens: d.screens.map((x, i) => (i === at ? { ...x, ...s } : x)) });
  const start = (id: string) => {
    const from = FLOW_STARTS.find((x) => x.id === id)!;
    if (touched && !window.confirm(`Start again with "${from.label}"? The screens you changed are replaced.`)) return;
    setD({ ...d, start: id, categories: [from.category], screens: structuredClone(from.screens) });
    setTouched(false);
    setAt(0);
  };
  const addItem = (kind: ItemKind) => setScreen({ items: [...screen.items, { kind, text: "", ...(isWords(kind) ? {} : { required: true }), ...(hasOptions(kind) ? { options: ["", ""] } : {}) }] });
  const move = (i: number, by: number) => { const items = [...screen.items]; [items[i], items[i + by]] = [items[i + by], items[i]]; setScreen({ items }); };
  const addScreen = () => {
    // The button of the screen before it leads on now
    change({ screens: [...d.screens.map((s, i) => (i === d.screens.length - 1 && s.button === "Send" ? { ...s, button: "Continue" } : s)), { title: `Screen ${d.screens.length + 1}`, button: "Send", items: [{ kind: "text", text: "", required: true }] }] });
    setAt(d.screens.length);
  };
  const save = async (publish: boolean) => {
    const wrong = !d.name.trim() ? "Write a name for the flow." : !d.categories.length ? "Choose at least one category." : cleanScreens(d.screens);
    if (typeof wrong === "string") { setError(wrong); return; }
    if (publish && !window.confirm("Publish this flow? After that it can't be changed any more, only copied.")) return;
    setError(""); setBusy(publish ? "publish" : "save");
    try {
      const r = await call<{ success: boolean; id: string; warning: string }>(API, "POST", { ...d, publish });
      if (!r.warning) return onSaved(publish ? "The flow is published. You can use it in a template now." : "The flow is saved as a draft.");
      setD({ ...d, id: r.id });
      setError(r.warning);
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  return (
    <Shell>
      <PageHeader icon={PanelsTopLeft} title={first.id ? "Change flow" : "Create flow"} description="Screens with questions that open inside WhatsApp." actions={<button type="button" onClick={() => { if (!touched || window.confirm("Leave without saving?")) onClose(); }} className={headerBtn.secondary}><ArrowLeft size={16} /> All flows</button>} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <section className={`${card} space-y-4`}>
            <label className={label}><span className="flex justify-between">Name <span className="font-normal text-slate-600">{d.name.length}/{NAME_LETTERS}</span></span><input className={field} maxLength={NAME_LETTERS} placeholder="Diwali survey" value={d.name} onChange={(e) => change({ name: e.target.value })} /></label>
            <fieldset>
              <legend className={label}>Categories</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {FLOW_CATEGORIES.map(([id, words]) => {
                  const on = d.categories.includes(id);
                  return <label key={id} className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold has-[:focus-visible]:ring-2 ${on ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}><input type="checkbox" className="sr-only" checked={on} onChange={() => change({ categories: on ? d.categories.filter((c) => c !== id) : [...d.categories, id] })} />{words}</label>;
                })}
              </div>
            </fieldset>
            {!d.id && (
              <fieldset>
                <legend className={label}>Start with</legend>
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                  {FLOW_STARTS.map((x) => <label key={x.id} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${d.start === x.id ? "border-emerald-600 bg-emerald-50 font-semibold" : "border-slate-200 hover:bg-slate-50"}`}><input type="radio" name="start" checked={d.start === x.id} onChange={() => start(x.id)} className="h-4 w-4 accent-emerald-600" />{x.label}</label>)}
                </div>
              </fieldset>
            )}
          </section>

          <section className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Screens">
              {d.screens.map((s, i) => <button key={i} type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={`max-w-44 truncate rounded-lg px-3 py-1.5 text-xs font-bold ${i === at ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{i + 1}. {s.title || "Screen"}</button>)}
              {d.screens.length < MOST_SCREENS && <button type="button" onClick={addScreen} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50"><Plus size={14} /> Add screen</button>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Title of the screen<input className={field} maxLength={30} value={screen.title} onChange={(e) => setScreen({ title: e.target.value })} /></label>
              <label className={label}>Button at the bottom<input className={field} maxLength={35} value={screen.button} onChange={(e) => setScreen({ button: e.target.value })} /></label>
            </div>
            <ul className="space-y-3">
              {screen.items.map((item, i) => <ItemEditor key={`${at}-${i}`} at={i} item={item} first={!i} last={i === screen.items.length - 1} onChange={(x) => setScreen({ items: screen.items.map((y, k) => (k === i ? x : y)) })} onMove={(by) => move(i, by)} onRemove={() => setScreen({ items: screen.items.filter((_, k) => k !== i) })} />)}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              {screen.items.length < MOST_ITEMS && (
                <select aria-label="Add to this screen" value="" onChange={(e) => addItem(e.target.value as ItemKind)} className={`${field} !mt-0 !w-auto font-semibold`}>
                  <option value="" disabled>Add to this screen…</option>
                  {["Text", "Answer", "Choice"].map((g) => <optgroup key={g} label={g}>{ITEM_KINDS.filter((k) => k.group === g).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</optgroup>)}
                </select>
              )}
              {d.screens.length > 1 && <button type="button" onClick={() => { if (window.confirm(`Remove "${screen.title}"?`)) { change({ screens: d.screens.filter((_, i) => i !== at) }); setAt(Math.max(0, at - 1)); } }} className="text-xs font-bold text-red-700 hover:underline">Remove this screen</button>}
            </div>
          </section>

          <section className={card}><label className={label}>Message after the customer has finished (you can leave it empty)<textarea className={field} rows={2} maxLength={1000} value={d.thanks} onChange={(e) => change({ thanks: e.target.value })} /></label></section>

          {error && <p role="alert" className={alertBox}>{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={!!busy} onClick={() => save(true)} className={mainBtn}>{busy === "publish" && <Loader2 size={16} className="animate-spin" />}Publish</button>
            <button type="button" disabled={!!busy} onClick={() => save(false)} className={plainBtn}>{busy === "save" && <Loader2 size={16} className="animate-spin" />}Save as draft</button>
          </div>
        </div>
        <aside aria-label="Preview" className="lg:sticky lg:top-6 lg:self-start"><FlowPreview screens={d.screens} at={at} onAt={setAt} /></aside>
      </div>
    </Shell>
  );
}

function Answers({ flow, onClose }: { flow: Flow; onClose: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { call<{ success: boolean; answers: Row[] }>(`${API}?answers=${flow.id}`).then((d) => setRows(d.answers)).catch((e: Error) => { setRows([]); setError(e.message); }); }, [flow.id]);
  // The questions as columns, in the order they are asked
  const columns = [...new Set((rows || []).flatMap((r) => r.answers.map((a) => a.q)))];
  return (
    <Shell>
      <PageHeader icon={PanelsTopLeft} title={flow.name} description="Answers of your customers" actions={<><button type="button" onClick={onClose} className={headerBtn.secondary}><ArrowLeft size={16} /> All flows</button>{!!rows?.length && <button type="button" onClick={() => downloadAnswers(flow.name, rows)} className={headerBtn.primary}><Download size={16} /> Download</button>}</>} />
      {error && <p role="alert" className={alertBox}>{error}</p>}
      {!rows ? <div role="status" aria-label="Loading the answers" className={`${card} space-y-3`}>{[0, 1, 2, 3].map((i) => <div key={i} className="ac-skeleton h-9" />)}</div>
        : !rows.length ? !error && <p className={`${card} py-12 text-center text-sm text-slate-700`}>No answers yet. They come here when a customer finishes the flow.</p>
        : (
          <div className={`${card} overflow-x-auto !p-0`}>
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-xs text-slate-600">{["Phone", "Time", ...columns].map((c, i) => <th key={i} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{c.length > 40 ? `${c.slice(0, 40)}…` : c}</th>)}</tr></thead>
              <tbody>{rows.map((r) => <tr key={r.id} className="border-b border-slate-100 align-top last:border-0"><td className="whitespace-nowrap px-4 py-3 font-semibold">+{r.phone}</td><td className="whitespace-nowrap px-4 py-3 text-slate-600">{when(r.at)}</td>{columns.map((q) => <td key={q} className="min-w-32 max-w-72 break-words px-4 py-3">{r.answers.find((a) => a.q === q)?.a || "-"}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
    </Shell>
  );
}

export default function MetaFlows() {
  const [flows, setFlows] = useState<Flow[] | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [reading, setReading] = useState<Flow | null>(null);
  const load = useCallback(() => call<{ success: boolean; flows: Flow[] }>(API).then((d) => { setFlows(d.flows); setError(""); }).catch((e: Error) => { setFlows((old) => old || []); setError(e.message); }), []);
  useEffect(() => { load(); }, [load]);

  const act = async (f: Flow, what: "publish" | "stop" | "delete") => {
    const ask = { publish: `Publish "${f.name}"? After that it can't be changed any more, only copied.`, stop: `Stop "${f.name}" for good? Templates with this flow stop working, and Meta can't switch it on again.`, delete: `Delete the draft "${f.name}"?` }[what];
    if (!window.confirm(ask)) return;
    setError(""); setDone(""); setBusy(f.id);
    try {
      if (what === "delete") await call(`${API}?id=${f.id}`, "DELETE"); else await call(API, "PATCH", { id: f.id, action: what });
      await load();
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  const preview = async (f: Flow) => {
    // Opened before the answer comes, else the browser blocks the new tab
    const tab = window.open("", "_blank");
    try {
      const { preview: url } = await call<{ success: boolean; preview: string }>(`${API}?id=${f.id}`);
      if (!url) throw new Error("Meta has no preview for this flow.");
      if (tab) { tab.opener = null; tab.location.href = url; }
    } catch (e) { tab?.close(); setError((e as Error).message); }
  };

  if (editing) return <Editor first={editing} onClose={() => { setEditing(null); load(); }} onSaved={(m) => { setEditing(null); setDone(m); load(); }} />;
  if (reading) return <Answers flow={reading} onClose={() => setReading(null)} />;
  return (
    <Shell>
      <PageHeader icon={PanelsTopLeft} title="Flows" description="Collect answers, sign-ups and bookings on screens inside WhatsApp. Send a published flow with a template." actions={<button type="button" onClick={() => { setDone(""); setEditing(fresh()); }} className={headerBtn.primary}><Plus size={16} /> Create flow</button>} />
      {done && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{done}</p>}
      {error && <p role="alert" className={alertBox}>{error}</p>}
      {!flows ? <div role="status" aria-label="Loading your flows" className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className={`${card} flex items-center gap-4`}><div className="flex-1 space-y-2"><div className="ac-skeleton h-4 w-1/3" /><div className="ac-skeleton h-3 w-1/2" /></div><div className="ac-skeleton h-8 w-24" /></div>)}</div>
        : !flows.length ? !error && <p className={`${card} py-12 text-center text-sm text-slate-700`}>No flows yet. Make your first one, for example a short survey.</p>
        : (
          <ul className="space-y-3">
            {flows.map((f) => {
              const [words, look] = STATUS[f.status] || [f.status, "bg-slate-100 text-slate-700"], draft = f.status === "DRAFT", own = !!f.screens;
              const copy = (id: string, name: string): Draft => ({ id, name, categories: f.categories, screens: structuredClone(f.screens!), thanks: f.thanks, start: "" });
              return (
                <li key={f.id} className={`${card} flex flex-wrap items-center gap-x-4 gap-y-3`}>
                  <div className="min-w-0 flex-1 basis-60">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="break-words text-sm font-bold text-slate-900">{f.name}</h2><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{words}</span></div>
                    <p className="mt-0.5 text-xs text-slate-600">{f.categories.map((c) => FLOW_CATEGORIES.find(([id]) => id === c)?.[1] || c).join(", ")}{!own && ". Made in WhatsApp Manager"}</p>
                    {f.mistake && <p className="mt-1 text-xs text-red-700">{f.mistake}</p>}
                  </div>
                  <button type="button" onClick={() => setReading(f)} className="text-sm font-semibold text-emerald-700 hover:underline">{f.answers} {f.answers === 1 ? "answer" : "answers"}</button>
                  <div className="flex items-center gap-1">
                    {busy === f.id && <Loader2 size={16} className="animate-spin text-slate-500" />}
                    {draft && <button type="button" disabled={!!busy} onClick={() => act(f, "publish")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">Publish</button>}
                    <button type="button" onClick={() => preview(f)} aria-label={`Preview of ${f.name} at Meta`} title="Preview at Meta" className={small}><ExternalLink size={16} /></button>
                    {draft && own && <button type="button" onClick={() => setEditing(copy(f.id, f.name))} aria-label={`Change ${f.name}`} title="Change" className={small}><Pencil size={16} /></button>}
                    {own && <button type="button" onClick={() => setEditing(copy("", `${f.name} copy`.slice(0, NAME_LETTERS)))} aria-label={`Copy ${f.name}`} title="Copy" className={small}><Copy size={16} /></button>}
                    {draft && <button type="button" disabled={!!busy} onClick={() => act(f, "delete")} aria-label={`Delete ${f.name}`} title="Delete" className={small}><Trash2 size={16} /></button>}
                    {(f.status === "PUBLISHED" || f.status === "THROTTLED") && <button type="button" disabled={!!busy} onClick={() => act(f, "stop")} className="rounded-lg px-2 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">Stop</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </Shell>
  );
}
