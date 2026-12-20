import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export type LegalSection = { title: string; body: (string | string[])[] };

/** Simple, readable layout for the legal documents. */
export default function LegalPage({ title, version, intro, sections }: { title: string; version: string; intro: string; sections: LegalSection[] }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        <p className="mt-1 text-xs text-slate-500">Version {version} · Last updated {LEGAL.lastUpdated}</p>
        <p className="mt-5 text-sm leading-relaxed text-slate-700">{intro}</p>
        <div className="mt-6 space-y-6">
          {sections.map((s, i) => (
            <section key={s.title}>
              <h2 className="text-base font-bold text-slate-900">{i + 1}. {s.title}</h2>
              <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-700">
                {s.body.map((b, j) =>
                  Array.isArray(b) ? (
                    <ul key={j} className="list-disc space-y-1 pl-5">{b.map((li) => <li key={li}>{li}</li>)}</ul>
                  ) : (
                    <p key={j}>{b}</p>
                  )
                )}
              </div>
            </section>
          ))}
        </div>
        <footer className="mt-10 border-t border-slate-100 pt-5 text-xs text-slate-500">
          <p>{LEGAL.companyName} · {LEGAL.supportEmail}</p>
          <p className="mt-1">Complaints: {LEGAL.grievanceOfficer.name} · {LEGAL.grievanceOfficer.email}</p>
          <p className="mt-3 flex flex-wrap gap-3">
            <Link href="/terms" className="hover:underline">Terms of Service</Link>
            <Link href="/acceptable-use" className="hover:underline">Acceptable Use</Link>
            <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
            <Link href="/reseller-agreement" className="hover:underline">Reseller Agreement</Link>
          </p>
        </footer>
      </article>
    </main>
  );
}
