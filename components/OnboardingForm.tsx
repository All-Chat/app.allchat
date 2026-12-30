"use client";

/** The public form a business fills in before its WhatsApp number is set up. The questions are in lib/onboarding.ts. */
import { useState } from "react";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { useBrand } from "@/components/BrandProvider";
import CountrySelect from "@/components/CountryCode";
import { acceptOf, FILE_FIELDS, fileProblem, MAX_ALL_MB, maxOf, readAnswers, SECTIONS, type Answers, type Field } from "@/lib/onboarding";
import { fullNumber } from "@/lib/phone";

const box = "mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 aria-[invalid=true]:border-red-500";
const name = "block text-sm font-semibold text-slate-700";

export default function OnboardingForm() {
  const brand = useBrand();
  const [a, setA] = useState<Answers>({ country: "India" });
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState({ key: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const set = (key: string, v: string) => {
    setA((old) => ({ ...old, [key]: v }));
    if (error.key === key) setError({ key: "", message: "" });
  };
  const show = (key: string, message: string) => {
    setError({ key, message });
    // In the middle, because the bar at the top would cover the question
    const el = document.getElementById(`q-${key}`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "center" });
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const answers = { ...a };
    for (const f of SECTIONS.flatMap((s) => s.fields)) if (f.type === "phone" && answers[f.key]) answers[f.key] = `+${fullNumber(answers[f.key], codes[f.key] || "91")}`;
    const r = readAnswers(answers);
    if ("message" in r) return show(r.key, r.message);
    if (Object.values(files).reduce((n, f) => n + (f?.size || 0), 0) > MAX_ALL_MB * 1024 * 1024) return show("", `All files together can be at most ${MAX_ALL_MB} MB. Please choose smaller files.`);
    if (!agree) return show("agree", "Please confirm that the details are correct");
    setBusy(true);
    setError({ key: "", message: "" });
    try {
      const body = new FormData();
      body.set("data", JSON.stringify({ answers, agree }));
      for (const f of FILE_FIELDS) if (files[f.key]) body.set(f.key, files[f.key]!);
      const res = await fetch("/api/onboarding", { method: "POST", body });
      // The web server in front answers without JSON when the files are too big for it
      const d = await res.json().catch(() => ({ message: res.status === 413 ? "The files are too big. Please choose smaller files." : "The form could not be saved. Please try again." }));
      if (d.success) {
        setSent(true);
        window.scrollTo(0, 0);
      } else show(d.key || "", d.message);
    } catch {
      show("", "The form could not be sent. Check your internet and try again. Your answers are still here.");
    }
    setBusy(false);
  };

  const choose = (f: Field, el: HTMLInputElement) => {
    const file = el.files?.[0];
    // So the same file can be chosen again after it was removed
    el.value = "";
    if (!file) return;
    const message = fileProblem(f, file);
    setError(message ? { key: f.key, message } : { key: "", message: "" });
    if (!message) setFiles((old) => ({ ...old, [f.key]: file }));
  };

  const input = (f: Field) => {
    const wrong = error.key === f.key;
    const same = { id: `q-${f.key}`, "aria-invalid": wrong || undefined, "aria-describedby": wrong ? `e-${f.key}` : f.hint ? `h-${f.key}` : undefined, className: box };
    const value = a[f.key] || "";
    if (FILE_FIELDS.includes(f)) {
      const file = files[f.key];
      return (
        <>
          <input {...same} type="file" accept={acceptOf(f)} onChange={(e) => choose(f, e.target)} className={`${box} cursor-pointer file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-emerald-800 ${file ? "hidden" : ""}`} />
          {file && (
            <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 py-1.5 pl-3.5 pr-1.5 text-sm text-slate-900">
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((old) => ({ ...old, [f.key]: undefined }))} className="rounded-lg p-2 text-slate-600 hover:bg-emerald-100"><X size={16} /></button>
            </div>
          )}
        </>
      );
    }
    if (f.type === "select") return (
      <select {...same} value={value} onChange={(e) => set(f.key, e.target.value)}>
        <option value="">Choose</option>
        {f.options?.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
    if (f.type === "area") return <textarea {...same} rows={3} maxLength={maxOf(f)} value={value} onChange={(e) => set(f.key, e.target.value)} />;
    const text = <input {...same} type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "url" ? "url" : "text"} maxLength={maxOf(f)} value={value} onChange={(e) => set(f.key, e.target.value)} />;
    if (f.type !== "phone") return text;
    return (
      <div className="flex gap-2">
        <CountrySelect value={codes[f.key] || "91"} onChange={(c) => setCodes({ ...codes, [f.key]: c })} className={`${box} !w-32 shrink-0`} />
        {text}
      </div>
    );
  };

  const problem = (key: string) => error.key === key && error.message && <p id={`e-${key}`} role="alert" className="mt-1.5 text-sm font-medium text-red-600">{error.message}</p>;
  const question = (f: Field) => {
    const label = <>{f.label}{f.optional && <span className="font-normal text-slate-500"> (optional)</span>}</>;
    const below = <>{f.hint && <p id={`h-${f.key}`} className="mt-1.5 text-xs text-slate-500">{f.hint}</p>}{problem(f.key)}</>;
    return <div key={f.key} className={f.type === "area" ? "sm:col-span-2" : ""}><label htmlFor={`q-${f.key}`} className={name}>{label}</label>{input(f)}{below}</div>;
  };

  if (sent) return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div role="status" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <CheckCircle2 size={40} className="mx-auto text-emerald-600" />
        <h1 className="mt-4 text-xl font-bold text-slate-900">We have your details</h1>
        <p className="mt-2 text-sm text-slate-600">We check them and contact you about the next step. Keep the phone with your WhatsApp number near you, because WhatsApp sends a code to it.</p>
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12">
      <form noValidate onSubmit={send} className="mx-auto max-w-3xl">
        <p className="text-sm font-bold text-emerald-700">{brand.name}</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">WhatsApp onboarding form</h1>
        <p className="mt-2 text-sm text-slate-600">We need these details to connect your number to WhatsApp Business. Never write a password, PIN or code in this form.</p>
        {SECTIONS.map((s, i) => (
          <section key={s.title} aria-labelledby={`s-${i}`} className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 id={`s-${i}`} className="text-lg font-bold text-slate-900">{i + 1}. {s.title}</h2>
            <p className="mt-0.5 text-sm text-slate-600">{s.about}</p>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">{s.fields.map(question)}</div>
          </section>
        ))}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-700">
            <input id="q-agree" type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); if (error.key === "agree") setError({ key: "", message: "" }); }} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
            <span>The details are correct, I may give them for this business, and {brand.name} may use them to set up WhatsApp. See the <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline">Privacy Policy</a>.</span>
          </label>
          {problem("agree")}
          {!error.key && error.message && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error.message}</p>}
          <button disabled={busy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">{busy && <Loader2 size={16} className="animate-spin" />} Send details</button>
        </div>
      </form>
    </main>
  );
}
