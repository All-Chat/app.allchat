"use client";

/** Admin Panel → Number Setup: one button per step, or all steps in order. AllChat admin only. */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Circle, Loader2, Play, RefreshCw, Search } from "lucide-react";
import BringNumber from "@/components/admin/BringNumber";
import type { SetupRow, SetupStep, StepResult } from "@/lib/number-setup";

const API = "/api/admin/number-setup";
const STEPS: { id: SetupStep; title: string; about: string }[] = [
  { id: "details", title: "Send details to Pinbot", about: "Tells Pinbot about this WhatsApp Business Account (WABA)." },
  { id: "credit", title: "Add credit line", about: "Shares the Pinbot credit line with the WABA, in INR." },
  { id: "subscribe", title: "Subscribe our app", about: "Incoming messages and delivery updates come to AllChat." },
  { id: "register", title: "Register the number", about: "Turns the number on for sending with the WhatsApp Cloud API." },
];
const PER_PAGE = 20;
const isReady = (n: SetupRow) => STEPS.every((s) => n.done[s.id]);
const doneCount = (n: SetupRow) => STEPS.filter((s) => n.done[s.id]).length;

async function call(body?: Record<string, unknown>) {
  const r = await fetch(API, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!d.success) throw new Error(d.message || "Something went wrong. Try again.");
  return d;
}

export default function NumberSetupPanel() {
  const [rows, setRows] = useState<SetupRow[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [shown, setShown] = useState(PER_PAGE);
  /** Numbers worked on now stay in the list when they are finished */
  const [touched, setTouched] = useState<string[]>([]);

  useEffect(() => {
    call()
      .then((d) => setRows(d.numbers))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!rows) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-slate-400" /></div>;

  const text = q.trim().toLowerCase();
  const found = rows.filter((n) => (text ? [n.userName, n.name, n.phone, n.phone.replace(/\D/g, ""), n.phoneNumberId, n.wabaId].some((v) => v.toLowerCase().includes(text)) : all || !isReady(n) || touched.includes(n.numberId)));
  const update = (n: SetupRow) => {
    setTouched((t) => (t.includes(n.numberId) ? t : [...t, n.numberId]));
    setRows((list) => (list || []).map((x) => (x.numberId === n.numberId && x.userId === n.userId ? n : x)));
  };

  return (
    <div className="space-y-3">
      <BringNumber onDone={(phone) => { void call().then((d) => { setRows(d.numbers); setQ(phone); }).catch(() => {}); }} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setShown(PER_PAGE); }} placeholder="Search user, number, WABA ID or Phone Number ID" aria-label="Search numbers" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20" />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Also show finished numbers
        </label>
      </div>
      <p className="text-xs text-slate-500">Older numbers can show as not finished although they work. Open one and AllChat asks Meta what is already done.</p>

      {found.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">{text ? "No number found." : "Every number is set up."}</p>}
      {found.slice(0, shown).map((n) => <NumberCard key={`${n.userId}-${n.numberId}`} n={n} onChange={update} />)}
      {found.length > shown && (
        <button onClick={() => setShown((s) => s + PER_PAGE)} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Show more ({found.length - shown})</button>
      )}
    </div>
  );
}

function NumberCard({ n, onChange }: { n: SetupRow; onChange: (n: SetupRow) => void }) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<SetupStep | "check" | "all" | "">("");
  const [current, setCurrent] = useState<SetupStep | "">("");
  const [notes, setNotes] = useState<Partial<Record<SetupStep, StepResult>>>({});
  const [problem, setProblem] = useState("");
  const [askPin, setAskPin] = useState(false);
  const [pin, setPin] = useState("");

  const ids = { userId: n.userId, numberId: n.numberId };
  const missing = [!n.wabaId && "WABA ID", !n.phoneNumberId && "Phone Number ID", !n.hasToken && "access token"].filter(Boolean).join(", ");
  const ready = isReady(n);

  const check = async () => {
    setBusy("check");
    setProblem("");
    try {
      const d = await call({ action: "check", ...ids });
      if (d.number) onChange(d.number);
      if (d.result.problems.length) setProblem(d.result.problems.join(" · "));
      setChecked(true);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const toggle = () => {
    if (!open && !checked && !missing) void check();
    setOpen(!open);
  };

  /** Runs one step; returns the number as it is now, or null when it failed */
  const step = async (id: SetupStep, again = false): Promise<SetupRow | null> => {
    setCurrent(id);
    setNotes((s) => ({ ...s, [id]: undefined }));
    let result: StepResult;
    let fresh: SetupRow | null = null;
    try {
      const d = await call({ action: "run", ...ids, step: id, again, ...(id === "register" && pin ? { pin } : {}) });
      result = d.result;
      fresh = d.number;
      if (fresh) onChange(fresh);
    } catch (e) {
      result = { ok: false, message: (e as Error).message };
    }
    setNotes((s) => ({ ...s, [id]: result }));
    if (id === "register") {
      setAskPin(!!result.needsPin);
      if (result.ok) setPin("");
    }
    setCurrent("");
    return result.ok ? fresh : null;
  };

  const who = `${n.phone || n.name} (${n.userName})`;
  const creditOk = () => window.confirm(`Share your Pinbot credit line with ${who}?\n\nWABA ${n.wabaId}. Its WhatsApp message costs will go to this credit line.`);

  const one = async (id: SetupStep) => {
    const again = n.done[id];
    if (id === "credit" && !creditOk()) return;
    if (again && id !== "credit" && !window.confirm("This step is already done. Run it again?")) return;
    setBusy(id);
    await step(id, again);
    setBusy("");
  };

  const everything = async () => {
    if (!n.done.credit && !creditOk()) return;
    setBusy("all");
    let now: SetupRow = n;
    for (const s of STEPS) {
      if (now.done[s.id]) continue;
      const next = await step(s.id);
      if (!next) break; // stop at the first problem
      now = next;
    }
    setBusy("");
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left hover:bg-slate-50 sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold text-slate-900">{n.phone || n.name || "WhatsApp number"}</span>
          <span className="block truncate text-xs text-slate-500">
            {n.userName}
            {n.phone && n.name ? ` · ${n.name}` : ""}
            {n.addedAt ? ` · added ${new Date(n.addedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}
          </span>
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{ready ? "Ready" : `${doneCount(n)} of ${STEPS.length} done`}</span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
          <p className="break-all text-xs text-slate-500">WABA ID {n.wabaId || "missing"} · Phone Number ID {n.phoneNumberId || "missing"}</p>
          {missing ? (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">This number has no {missing}. Add it in the user&apos;s Settings first.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={everything} disabled={!!busy || ready} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                  {busy === "all" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} {ready ? "All steps done" : doneCount(n) ? "Do the remaining steps" : "Do all steps"}
                </button>
                <button onClick={check} disabled={!!busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <RefreshCw size={15} className={busy === "check" ? "animate-spin" : ""} /> {busy === "check" ? "Asking Meta…" : "Check with Meta"}
                </button>
              </div>
              {problem && <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span className="min-w-0 break-words">{problem}</span></p>}

              <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {STEPS.map((s, i) => {
                  const done = n.done[s.id];
                  const note = notes[s.id];
                  const failed = note ? !note.ok : !done && !!n.errors[s.id];
                  const message = note?.message || (failed ? n.errors[s.id] : "");
                  return (
                    <li key={s.id} className="flex flex-wrap items-center gap-3 p-3.5">
                      {current === s.id ? <Loader2 size={20} className="shrink-0 animate-spin text-sky-600" /> : done ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : failed ? <AlertTriangle size={20} className="shrink-0 text-red-500" /> : <Circle size={20} className="shrink-0 text-slate-300" />}
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="text-sm font-semibold text-slate-900">{i + 1}. {s.title}</p>
                        <p className="text-xs text-slate-500">{s.about}</p>
                        {message && <p role="status" className={`mt-1 break-words text-xs font-medium ${failed ? "text-red-600" : "text-emerald-700"}`}>{message}</p>}
                        {s.id === "register" && !done && askPin && (
                          <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="off" placeholder="6-digit PIN" aria-label="Two-step verification PIN" className="mt-2 w-36 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-400" />
                        )}
                      </div>
                      <button onClick={() => one(s.id)} disabled={!!busy || (s.id === "credit" && !n.done.details) || (s.id === "register" && askPin && pin.length !== 6)} className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-bold disabled:opacity-40 ${done ? "text-slate-500 hover:bg-slate-100" : "bg-slate-900 text-white hover:bg-slate-700"}`}>
                        {done ? "Run again" : failed ? "Try again" : "Run"}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      )}
    </div>
  );
}
