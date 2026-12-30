"use client";

/** Admin Panel → Setup → Onboarding forms: what businesses filled in on /onboarding. */
import { useEffect, useState } from "react";
import { Check, Copy, Download, FileText, Loader2, Trash2 } from "lucide-react";
import { SECTIONS, type Answers } from "@/lib/onboarding";

type Form = { _id: string; answers: Answers; files?: { key: string; name: string }[]; host: string; done: boolean; createdAt: string };
const button = "flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50";

async function call(body?: object) {
  const r = await fetch("/api/admin/onboarding", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!d.success) throw new Error(d.message || "Something went wrong. Try again.");
  return d;
}

export default function OnboardingPanel() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    call().then((d) => setForms(d.forms)).catch((e) => setError(e.message));
  }, []);

  const change = async (body: { id: string; done?: boolean; remove?: boolean }) => {
    setError("");
    try {
      await call(body);
      setForms((list) => (list || []).filter((f) => !body.remove || f._id !== body.id).map((f) => (f._id === body.id ? { ...f, done: !!body.done } : f)));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/onboarding`);
      setCopied(true);
    } catch {
      setError(`Copy this link: ${window.location.origin}/onboarding`);
    }
  };

  return (
    <div className="space-y-3">
      <button onClick={copy} className={button}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Link copied" : "Copy the link of the form"}</button>
      {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {!forms && !error && <div className="flex justify-center py-16"><Loader2 className="animate-spin text-slate-400" /></div>}
      {forms?.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">No forms yet. Send the link to a new customer.</p>}
      {forms?.map((f) => (
        <details key={f._id} className="rounded-2xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 p-4 text-sm text-slate-600">
            <span className="font-bold text-slate-900">{f.answers.legalName}</span>
            <span>+{f.answers.waNumber}</span>
            <span>{new Date(f.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
            <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${f.done ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-800"}`}>{f.done ? "Done" : "New"}</span>
          </summary>
          <div className="space-y-5 border-t border-slate-200 p-4">
            {SECTIONS.map((s) => (
              <section key={s.title}>
                <h2 className="text-sm font-bold text-slate-900">{s.title}</h2>
                <dl className="mt-2 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  {s.fields.filter((x) => f.answers[x.key]).map((x) => <div key={x.key} className="min-w-0"><dt className="text-slate-500">{x.label}</dt><dd className="whitespace-pre-wrap break-words text-slate-900">{x.type === "url" ? <a href={f.answers[x.key]} target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline">{f.answers[x.key]}</a> : <>{x.type === "phone" && "+"}{f.answers[x.key]}</>}</dd></div>)}
                </dl>
                <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  {s.fields.flatMap((x) => (f.files || []).filter((p) => p.key === x.key).map((p) => {
                    const href = `/api/admin/onboarding/file?id=${f._id}&key=${p.key}`;
                    return (
                      <li key={p.key} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">
                        <a href={href} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 hover:bg-slate-50">
                          <FileText size={18} className="shrink-0 text-emerald-700" />
                          <span className="min-w-0"><span className="block font-semibold text-slate-900">{x.label}</span><span className="block truncate text-xs text-slate-500">{p.name}</span></span>
                        </a>
                        <a href={`${href}&download=1`} aria-label={`Download ${x.label}`} className="rounded-lg p-2.5 text-slate-600 hover:bg-slate-50"><Download size={16} /></a>
                      </li>
                    );
                  }))}
                </ul>
              </section>
            ))}
            <p className="text-xs text-slate-500">Filled in on {f.host}</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => change({ id: f._id, done: !f.done })} className={button}><Check size={16} /> {f.done ? "Mark as new" : "Mark as done"}</button>
              <button onClick={() => window.confirm(`Delete the form of ${f.answers.legalName} and its files? It can't be brought back.`) && change({ id: f._id, remove: true })} className={`${button} text-red-700`}><Trash2 size={16} /> Delete</button>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}
