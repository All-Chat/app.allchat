"use client";

/**
 * Required legal tick boxes before creating a template or sending to many people.
 * Call onChange(true) only when every box is ticked; send consentToken(kind) to the server.
 */
import { useState } from "react";
import { ShieldCheck, Check } from "lucide-react";
import { CONSENT_TEXTS, type ConsentKind } from "@/lib/consent-text";

export default function LegalConfirm({ kind, onChange, className = "" }: { kind: ConsentKind; onChange: (allTicked: boolean) => void; className?: string }) {
  const texts = CONSENT_TEXTS[kind];
  const [ticked, setTicked] = useState<boolean[]>(() => texts.map(() => false));
  const all = ticked.every(Boolean);

  const toggle = (i: number) => {
    const next = ticked.map((t, j) => (j === i ? !t : t));
    setTicked(next);
    onChange(next.every(Boolean));
  };

  return (
    <div className={`rounded-xl border p-4 ${all ? "border-emerald-200 bg-emerald-50/50" : "border-amber-200 bg-amber-50/60"} ${className}`}>
      <p className={`mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${all ? "text-emerald-700" : "text-amber-800"}`}>
        <ShieldCheck size={14} /> {kind === "bulk" ? "Before sending: confirm all three" : "Before submitting: confirm all three"}
      </p>
      <div className="space-y-2">
        {texts.map((t, i) => (
          <label key={i} className="flex cursor-pointer items-start gap-2.5">
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${ticked[i] ? "border-emerald-500 bg-emerald-500" : "border-slate-300 bg-white"}`}
            >
              {ticked[i] && <Check size={13} className="text-white" strokeWidth={3} />}
            </span>
            <input type="checkbox" className="sr-only" checked={ticked[i]} onChange={() => toggle(i)} />
            <span className="text-[13px] leading-relaxed text-slate-700">{t}</span>
          </label>
        ))}
      </div>
      <p className="mt-2.5 text-[10px] text-slate-400">Your confirmation is saved with the date, time and your IP address.</p>
    </div>
  );
}
