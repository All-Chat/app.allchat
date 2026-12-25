"use client";

/** An on/off switch with its text next to it. */
export default function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-start gap-3 text-left disabled:cursor-not-allowed disabled:opacity-60">
      <span className={`mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? "bg-emerald-600" : "bg-slate-400"}`}><span className={`ac-knob h-5 w-5 rounded-full shadow transition-transform ${on ? "translate-x-5" : ""}`} /></span>
      <span><span className="block text-sm font-semibold text-slate-800">{label}</span>{hint && <span className="mt-0.5 block text-xs text-slate-600">{hint}</span>}</span>
    </button>
  );
}
