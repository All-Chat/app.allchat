"use client";

/** Settings → WhatsApp numbers: a newly connected number is set up by itself; this shows how far it is (lib/number-setup.ts). */
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";

type Row = { numberId: string; phone: string; steps: Record<string, boolean>; working: boolean; failed: boolean; needsPin: boolean; retry: boolean };
const STEPS: [string, string][] = [["details", "Tell our WhatsApp partner"], ["credit", "Add the credit line"], ["subscribe", "Connect the app"], ["register", "Register the number"]];

const own = async (body?: object) => (await fetch("/api/settings/number-setup", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" })).json();

/** `newest` = the number that was connected just now; `send` = how the server is asked, when nobody is signed in (never a new function each time) */
export default function NumberSetupSteps({ newest, onReady, send = own }: { newest: string; onReady: () => void; send?: typeof own }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [running, setRunning] = useState("");
  const had = useRef(0);

  const load = useCallback(async () => {
    try {
      const d = await send();
      if (!d.success) return;
      setRows(d.numbers);
      if (had.current > d.numbers.length) onReady();
      had.current = d.numbers.length;
    } catch {
      /* the next look tries again */
    }
  }, [onReady, send]);
  const run = useCallback(async (numberId: string, typed = "") => {
    setRunning(numberId);
    setError("");
    try {
      const d = await send({ numberId, pin: typed });
      if (!d.success) setError(d.message);
    } catch {
      /* it goes on by itself on the server */
    }
    setRunning("");
    load();
  }, [load, send]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (!newest) return;
    const t = setTimeout(() => {
      load();
      run(newest);
    }, 0);
    return () => clearTimeout(t);
  }, [newest, load, run]);
  const waiting = rows.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => !document.hidden && load(), running ? 3000 : 15_000);
    return () => clearInterval(t);
  }, [waiting, running, load]);

  return rows.map((r) => {
    const busy = running === r.numberId || r.working;
    const now = STEPS.find(([k]) => !r.steps[k])?.[0];
    return (
      <div key={r.numberId} role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
        <p className="font-bold text-slate-900">Setting up {r.phone}</p>
        <p className="mt-0.5 text-sm text-slate-600">{busy ? "This takes about a minute. You don't have to do anything." : r.needsPin ? "One thing is needed from you." : r.retry ? "Not everything worked yet. We try again by ourselves in some minutes." : "We are looking at this number for you. Please contact us if it takes longer than a day."}</p>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {STEPS.map(([k, text]) => (
            <li key={k} className={`flex items-center gap-2 ${r.steps[k] ? "text-emerald-800" : "text-slate-600"}`}>
              {r.steps[k] ? <CheckCircle2 size={17} className="text-emerald-600" /> : busy && k === now ? <Loader2 size={17} className="animate-spin text-emerald-600" /> : <Circle size={17} className="text-slate-400" />} {text}
            </li>
          ))}
        </ul>
        {r.needsPin && !busy && (
          <form onSubmit={(e) => { e.preventDefault(); run(r.numberId, pin); }} className="mt-4 border-t border-emerald-200 pt-4">
            <label className="text-sm font-semibold text-slate-700">This number has a two-step PIN in WhatsApp. Type its 6 numbers:
              <input inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} className="mt-2 block w-36 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-center font-mono text-lg tracking-widest outline-none focus:border-emerald-400" />
            </label>
            <button disabled={pin.length !== 6} className="mt-3 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300">Go on</button>
          </form>
        )}
        {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      </div>
    );
  });
}
