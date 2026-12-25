"use client";

/** Side panel of the workflow editor: write like a customer and see what the workflow does. Nothing leaves the browser. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, Loader2, Phone, RotateCcw, Send, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { renderWhatsApp } from "@/components/WhatsAppText";
import { newPerson, testMessage, testQuiet, type TestEnv, type TestEvent, type TestFlow } from "@/lib/workflow-test";

type Names = Pick<TestEnv, "tags" | "forms" | "pipelines" | "drips">;
type Row = TestEvent & { key: number };

export default function TestPanel({ getFlow, others, onStep, onClose }: { getFlow: () => TestFlow | string; others: TestFlow[]; onStep: (id: string) => void; onClose: () => void }) {
  const [names, setNames] = useState<Names | null>(null);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [hours, setHours] = useState<TestEnv["hours"]>("clock");
  const [web, setWeb] = useState<TestEnv["web"]>("success");
  const [person, setPerson] = useState(newPerson);
  const state = useRef(newPerson());
  const run = useRef(0);
  const nextKey = useRef(1);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    call<Names & { success: boolean }>("/api/workflow/test", "POST").then(setNames).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [rows, busy]);

  const restart = () => {
    run.current++;
    state.current = { ...newPerson(), name: state.current.name };
    setPerson(state.current);
    setRows([]);
    setBusy(false);
    setQuiet(false);
    onStep("");
    box.current?.focus();
  };
  const play = useCallback(async (job: (env: TestEnv, emit: (e: TestEvent) => Promise<void>) => Promise<void>) => {
    if (!names) return;
    const mine = ++run.current;
    const add = (e: TestEvent) => setRows((r) => [...r, { ...e, key: nextKey.current++ }]);
    const flow = getFlow();
    if (typeof flow === "string") return add({ type: "note", text: flow, tone: "warn" });
    setBusy(true);
    // Started again meanwhile: the old run ends here
    const gone = new Error("restarted");
    const emit = async (e: TestEvent) => {
      if (run.current !== mine) throw gone;
      add(e);
      await new Promise((r) => setTimeout(r, e.type === "wait" ? e.ms : e.type === "out" ? 350 : 80));
      if (run.current !== mine) throw gone;
    };
    try {
      await job({ ...names, flow, others, hours, web }, emit);
    } catch (e) {
      if (e === gone) return;
      add({ type: "note", text: "The test stopped because of a problem in this workflow.", tone: "warn" });
      console.error("[workflow test]", e);
    }
    setPerson({ ...state.current });
    setQuiet(!!state.current.quiet);
    setBusy(false);
  }, [names, getFlow, others, hours, web]);
  const say = (message: string, buttonId?: string) => play((env, emit) => testMessage(env, state.current, { text: message, buttonId }, emit, onStep));

  const lastOut = [...rows].reverse().find((r) => r.type === "out" && r.buttons);
  const choice = "w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-800";
  return (
    <aside aria-label="Test this workflow" className="ac-flow-test absolute inset-0 z-40 flex w-full shrink-0 flex-col border-l border-gray-200 bg-white md:static md:w-[340px]">
      <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
        <div className="min-w-0 flex-1"><p className="text-sm font-bold text-gray-900">Test</p><p className="text-xs text-gray-600">Nothing is sent to WhatsApp and nothing is charged.</p></div>
        <button type="button" onClick={restart} title="Start again" aria-label="Start again" className="rounded-lg p-2 text-gray-600 hover:bg-gray-100"><RotateCcw size={16} /></button>
        <button type="button" onClick={onClose} title="Close the test" aria-label="Close the test" className="rounded-lg p-2 text-gray-600 hover:bg-gray-100"><X size={16} /></button>
      </div>
      <details className="border-b border-gray-100 px-4 py-2 text-xs text-gray-700">
        <summary className="cursor-pointer font-semibold">Test customer: {person.name}{person.tags.length > 0 && ` · ${person.tags.join(", ")}`}{person.optedOut && " · opted out"}</summary>
        <div className="grid gap-2 py-2">
          <label>Name of the customer<input value={person.name} maxLength={60} onChange={(e) => { state.current.name = e.target.value; setPerson({ ...person, name: e.target.value }); }} className={`${choice} mt-1`} /></label>
          <label>Business hours<select value={hours} onChange={(e) => setHours(e.target.value as TestEnv["hours"])} className={`${choice} mt-1`}><option value="clock">What it is right now</option><option value="open">Act as if open</option><option value="closed">Act as if closed</option></select></label>
          <label>Webhook step answers<select value={web} onChange={(e) => setWeb(e.target.value as TestEnv["web"])} className={`${choice} mt-1`}><option value="success">Success</option><option value="failed">Failed</option></select></label>
        </div>
      </details>

      <div className="ac-chat-bg flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {!error && !rows.length && <p className="rounded-xl bg-white/90 px-3 py-4 text-center text-sm text-gray-700">Write a message like a customer, for example a word that starts this workflow. You don&apos;t have to save first.</p>}
        {rows.map((r) => r.type === "note" || r.type === "wait" ? (
          <p key={r.key} className={`mx-auto w-fit max-w-[92%] whitespace-pre-wrap break-words rounded-lg px-3 py-1.5 text-center text-xs ${r.type === "note" && r.tone ? "bg-amber-50 font-semibold text-amber-900" : "bg-white/90 text-gray-700"}`}>{r.text}</p>
        ) : (
          <div key={r.key} className={`flex ${r.type === "in" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm text-gray-900 shadow-sm ${r.type === "in" ? "bg-[#D9FDD3]" : "bg-white"}`}>
              {r.media && (r.media.type === "image" && /^(https?:|\/)/.test(r.media.url)
                // eslint-disable-next-line @next/next/no-img-element -- the photo of this step
                ? <img src={r.media.url} alt="" className="mb-1.5 max-h-40 w-full rounded-lg object-cover" />
                : <p className="mb-1.5 flex items-center gap-2 rounded-lg bg-gray-100 px-2 py-2 text-xs font-semibold"><FileText size={15} /> {r.media.type || "File"}</p>)}
              {r.text ? <p className="whitespace-pre-wrap break-words">{renderWhatsApp(r.text)}</p> : <p className="italic text-gray-500">(no text)</p>}
              {r.link && <a href={r.link.to} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center justify-center gap-1.5 border-t border-gray-200 pt-2 font-semibold text-sky-700">{r.link.to.startsWith("tel:") ? <Phone size={13} /> : <ExternalLink size={13} />} {r.link.label}</a>}
              {r.buttons && <div className="mt-2 space-y-1 border-t border-gray-200 pt-2">{r.list && <p className="text-xs text-gray-600">List: {r.list}</p>}{r.buttons.map((b) => <button key={b.id} type="button" disabled={busy || r !== lastOut} onClick={() => say(b.label, b.id)} className="block w-full rounded-lg border border-gray-200 px-2 py-1.5 text-center text-sm font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-60">{b.label}</button>)}</div>}
            </div>
          </div>
        ))}
        {busy && <Loader2 size={16} className="animate-spin text-emerald-700" />}
        <div ref={end} />
      </div>
      {quiet && !busy && <button type="button" onClick={() => play((env, emit) => testQuiet(env, state.current, emit))} className="border-t border-gray-100 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Test what happens when the customer does not answer</button>}
      <form onSubmit={(e) => { e.preventDefault(); if (!text.trim() || busy || !names) return; const m = text; setText(""); say(m); }} className="flex gap-2 border-t border-gray-100 p-3">
        <input ref={box} autoFocus value={text} onChange={(e) => setText(e.target.value)} disabled={!names} placeholder={names || error ? "Message from the customer" : "Loading…"} aria-label="Message from the customer" className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900" />
        <button disabled={busy || !text.trim() || !names} aria-label="Send in the test" className="rounded-xl bg-emerald-600 px-3 text-white hover:bg-emerald-700 disabled:opacity-50"><Send size={16} /></button>
      </form>
    </aside>
  );
}
