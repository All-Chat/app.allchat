"use client";

/** Team → Team Report: how many Live Chat chats each person handled and how fast they answered (lib/team-report.ts). */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Gauge, Loader2 } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";

type Member = { id: string; name: string; owner: boolean; chats: number; replies: number; answered: number; usualMs: number | null; within5: number | null; given: number };
type Data = { since: string | null; cut: boolean; everyone: boolean; members: Member[]; others: { replies: number } | null; waiting?: { count: number; long: number; list: { phone: string; number: string; name: string; text: string; since: string }[] } };
type Key = "name" | "chats" | "replies" | "usualMs" | "within5" | "given";

const PERIODS: [number, string][] = [[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"], [0, "Lifetime"]];
const COLUMNS: { key: Key; label: string; hint: string }[] = [
  { key: "chats", label: "Chats handled", hint: "Different customers they wrote to" },
  { key: "replies", label: "Messages sent", hint: "Messages they sent in Live Chat" },
  { key: "usualMs", label: "Usual reply time", hint: "Half of their replies were faster than this" },
  { key: "within5", label: "In 5 minutes", hint: "How many customers got an answer within 5 minutes" },
  { key: "given", label: "Transferred to them", hint: "Chats that are transferred to them right now" },
];

function wait(ms: number | null) {
  if (ms === null) return "-";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} sec`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`;
}
const show = (m: Member, k: Key) => (k === "usualMs" ? wait(m.usualMs) : k === "within5" ? (m.within5 === null ? "-" : `${m.within5}%`) : String(m[k]));

export default function TeamReportPage() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [allWaiting, setAllWaiting] = useState(false);
  /** When the page got its data, so the waiting times fit */
  const [now, setNow] = useState(0);
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: "chats", up: false });

  useEffect(() => {
    let on = true;
    fetch(`/api/team-report?days=${days}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!on) return;
        if (!d.success) throw new Error(d.message);
        setData(d);
        setNow(Date.now());
        setError("");
      })
      .catch((e) => on && setError(e.message || "Could not load the report. Please try again."))
      .finally(() => on && setBusy(false));
    return () => {
      on = false;
    };
  }, [days]);

  const rows = [...(data?.members || [])].sort((a, b) => {
    if (sort.key === "name") return a.name.localeCompare(b.name) * (sort.up ? 1 : -1);
    const x = a[sort.key], y = b[sort.key];
    // Nothing to show always comes last
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (x - y) * (sort.up ? 1 : -1);
  });
  const by = (key: Key) => setSort((s) => (s.key === key ? { key, up: !s.up } : { key, up: key === "name" || key === "usualMs" }));
  const Arrow = sort.up ? ArrowUp : ArrowDown;
  const nothing = !!data && rows.every((m) => !m.replies);

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-6xl">
          <PageHeader icon={Gauge} title="Team Report" description="How many chats each person handles, and how fast they answer." />
          <div className="my-4 flex flex-wrap items-center gap-2" role="group" aria-label="Period">
            {PERIODS.map(([d, text]) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => { if (d !== days) { setBusy(true); setDays(d); } }} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${days === d ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>{text}</button>
            ))}
            {busy && <Loader2 size={18} className="ml-1 animate-spin text-emerald-600" aria-label="Loading" />}
          </div>
          {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
          {data && (
            <>
              {nothing && <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">No replies are counted in this time yet. Counting starts with the first reply that someone sends in Live Chat after this report was added.</p>}
              {data.waiting && (
                <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="font-bold text-slate-900">Waiting for an answer now: {data.waiting.count}</h2>
                  <p className="text-sm text-slate-600">{!data.waiting.count ? "Nobody is waiting. Well done!" : data.waiting.long ? `${data.waiting.long} of them for more than one hour. The longest wait is first.` : "Nobody waits longer than one hour."}</p>
                  {!!data.waiting.list.length && <ul className="mt-2 divide-y divide-slate-100">{data.waiting.list.slice(0, allWaiting ? 30 : 5).map((w) => { const ms = Math.max(0, now - new Date(w.since).getTime()); return <li key={`${w.number}:${w.phone}`}><Link href={`/chat?phone=${w.phone}&number=${w.number}`} className="flex items-center gap-3 rounded-lg py-2 text-sm hover:bg-slate-50"><span className="min-w-0 flex-1"><b className="block truncate text-slate-900">{w.name}</b><span className="block truncate text-slate-600">{w.text}</span></span><span className={`shrink-0 font-semibold ${ms > 3600_000 ? "text-red-700" : "text-slate-700"}`}>{wait(ms)}</span></Link></li>; })}</ul>}
                  {data.waiting.list.length > 5 && !allWaiting && <button onClick={() => setAllWaiting(true)} className="mt-2 text-sm font-semibold text-emerald-700 hover:underline">Show more</button>}
                </section>
              )}
              <section className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${busy ? "opacity-60" : ""}`}>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th scope="col" aria-sort={sort.key === "name" ? (sort.up ? "ascending" : "descending") : undefined} className="px-5 py-3 text-left font-semibold"><button onClick={() => by("name")} className="inline-flex items-center gap-1 hover:text-slate-900">Person {sort.key === "name" && <Arrow size={13} />}</button></th>
                        {COLUMNS.map((c) => (
                          <th key={c.key} scope="col" title={c.hint} aria-sort={sort.key === c.key ? (sort.up ? "ascending" : "descending") : undefined} className="px-4 py-3 text-right font-semibold"><button onClick={() => by(c.key)} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-slate-900">{c.label} {sort.key === c.key && <Arrow size={13} />}</button></th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((m) => (
                        <tr key={m.id}>
                          <th scope="row" className="px-5 py-3.5 text-left font-semibold text-slate-900">{m.name}{m.owner && <span className="ml-2 text-xs font-normal text-slate-500">Owner</span>}</th>
                          {COLUMNS.map((c) => <td key={c.key} className="px-4 py-3.5 text-right tabular-nums text-slate-800">{show(m, c.key)}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="divide-y divide-slate-100 md:hidden">
                  {rows.map((m) => (
                    <li key={m.id} className="p-4">
                      <p className="font-bold text-slate-900">{m.name}{m.owner && <span className="ml-2 text-xs font-normal text-slate-500">Owner</span>}</p>
                      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                        {COLUMNS.map((c) => <div key={c.key}><dt className="text-xs text-slate-500">{c.label}</dt><dd className="font-semibold tabular-nums text-slate-900">{show(m, c.key)}</dd></div>)}
                      </dl>
                    </li>
                  ))}
                </ul>
              </section>
              <div className="mt-4 space-y-1.5 text-sm text-slate-600">
                <p>The clock starts at the customer&apos;s first message without an answer, and stops when a person replies. Nights and holidays count too.</p>
                <p>Only WhatsApp replies from Live Chat are counted. Campaigns, workflows and the AI Agent are not.</p>
                {data.since && <p>Counted since {new Date(data.since).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" })}.</p>}
                {data.others && <p>{data.others.replies} more {data.others.replies === 1 ? "message was" : "messages were"} sent by people who left the team, or by support.</p>}
                {data.cut && <p>This is a very busy time, so only the newest 1,00,000 messages are counted.</p>}
                {!data.everyone && <p>You see yourself and the users you added.</p>}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
