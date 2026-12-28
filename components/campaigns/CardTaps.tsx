"use client";

/** Campaign report of a carousel: how many people tapped each card (lib/card-report.ts). A click on a card shows who. */
import { renderWhatsApp } from "@/components/WhatsAppText";

export type CarouselTaps = { card: number; text: string; people: number; buttons: { text: string; kind: string; people: number; taps: number }[] }[] | null;

const people = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;

export default function CardTaps({ carousel, value, onChange }: { carousel: NonNullable<CarouselTaps>; value: number; onChange: (card: number) => void }) {
  const most = Math.max(1, ...carousel.map((c) => c.people));
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="card-taps">
      <h3 id="card-taps" className="text-sm font-bold text-slate-900">Which card people tapped</h3>
      <p className="mt-0.5 text-xs text-slate-600">Choose a card to see who tapped it in the list below.</p>
      <ul className="mt-3 space-y-1">
        {carousel.map((c) => (
          <li key={c.card}>
            <button type="button" aria-pressed={value === c.card} onClick={() => onChange(value === c.card ? 0 : c.card)} className={`grid w-full gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-left sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] ${value === c.card ? "border-emerald-500 bg-emerald-50" : "border-transparent hover:bg-slate-50"}`}>
              <span className="min-w-0"><span className="block text-xs font-bold text-slate-900">Card {c.card}</span>{c.text && <span className="block truncate text-xs text-slate-600">{renderWhatsApp(c.text)}</span>}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-3">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${(c.people / most) * 100}%` }} /></span>
                  <span className="w-20 shrink-0 text-right text-xs font-bold tabular-nums text-slate-900">{people(c.people)}</span>
                </span>
                {c.buttons.map((b) => <span key={b.text + b.kind} className="mt-1 block text-xs text-slate-600">{b.text}{b.kind === "link" ? " (link)" : ""}: {people(b.people)}{b.taps > b.people ? `, ${b.taps.toLocaleString("en-IN")} taps` : ""}</span>)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {value > 0 && <button type="button" onClick={() => onChange(0)} className="mt-2 text-xs font-semibold text-emerald-700 underline">Show everyone again</button>}
    </section>
  );
}
