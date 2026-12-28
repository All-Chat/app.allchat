"use client";

/** The flow as the customer sees it inside WhatsApp. The buttons go from screen to screen. */
import { CalendarDays, ChevronDown, X } from "lucide-react";
import type { FlowItem, FlowScreen } from "@/lib/meta-flows";

const line = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[13px] text-slate-600";
function Item({ item }: { item: FlowItem }) {
  const text = item.text.trim() || "…", star = item.required === false ? <span className="text-slate-600"> (optional)</span> : null;
  if (item.kind === "heading") return <p className="break-words text-lg font-bold leading-snug text-slate-900">{text}</p>;
  if (item.kind === "subheading") return <p className="break-words text-[15px] font-bold text-slate-900">{text}</p>;
  if (item.kind === "body") return <p className="whitespace-pre-wrap break-words text-[13px] text-slate-700">{text}</p>;
  if (item.kind === "optin") return <p className="flex items-start gap-2.5 text-[13px] text-slate-800"><span className="mt-0.5 h-4 w-4 shrink-0 rounded border-2 border-slate-400" /><span className="min-w-0 break-words">{text}{star}</span></p>;
  if (item.kind === "radio" || item.kind === "checkbox") return (
    <div>
      <p className="break-words text-[13px] font-semibold text-slate-900">{text}{star}</p>
      <ul className="mt-1 divide-y divide-slate-100">{(item.options || []).map((o, i) => <li key={i} className="flex items-center justify-between gap-3 py-2 text-[13px] text-slate-800"><span className="min-w-0 break-words">{o || "…"}</span><span className={`h-4 w-4 shrink-0 border-2 border-slate-400 ${item.kind === "radio" ? "rounded-full" : "rounded"}`} /></li>)}</ul>
    </div>
  );
  return <p className={`${line} flex justify-between gap-2 ${item.kind === "textarea" ? "min-h-16" : ""}`}><span className="min-w-0 break-words">{text}{star}</span>{item.kind === "dropdown" ? <ChevronDown size={16} className="shrink-0" /> : item.kind === "date" ? <CalendarDays size={16} className="shrink-0" /> : null}</p>;
}

export default function FlowPreview({ screens, at, onAt }: { screens: FlowScreen[]; at: number; onAt: (i: number) => void }) {
  const s = screens[at] || screens[0];
  if (!s) return null;
  return (
    <div className="mx-auto w-full max-w-[300px]">
      <div className="flex h-[540px] flex-col overflow-hidden rounded-[2rem] border-[7px] border-slate-800 bg-[#e5ddd5]">
        <div className="h-12 shrink-0 bg-[#075e54]" />
        <div className="-mt-3 flex min-h-0 flex-1 flex-col rounded-t-2xl bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3"><X size={17} className="shrink-0 text-slate-600" /><p className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold text-slate-900">{s.title || "…"}</p><span className="w-4" /></div>
          <div key={at} className="ac-animate-fade-up min-h-0 flex-1 space-y-4 overflow-y-auto p-4">{s.items.map((item, i) => <Item key={i} item={item} />)}</div>
          <div className="border-t border-slate-100 p-3">
            <button type="button" onClick={() => onAt((at + 1) % screens.length)} className="w-full truncate rounded-full bg-[#1b8755] px-4 py-2.5 text-sm font-semibold text-white">{s.button || "…"}</button>
          </div>
        </div>
      </div>
      {screens.length > 1 && <p className="mt-2 text-center text-xs text-slate-600">Screen {at + 1} of {screens.length}</p>}
    </div>
  );
}
