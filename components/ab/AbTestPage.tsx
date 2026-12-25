"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FlaskConical, Loader2, Trophy } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";

type Saved = { _id: string; name: string; templateName: string; languageCode: string; totalMessages: number; trackLinks: boolean };
type Test = { _id: string; name: string; by: "read" | "reply" | "click"; status: string; winner: "" | "a" | "b"; note: string; tested: number; rest: number; decideAt: string; createdAt: string; sentRest: boolean; a: number; b: number };
type Data = { success: boolean; tests: Test[]; saved: Saved[] };
const BY = { read: "Most people read it", reply: "Most people answer", click: "Most people click the link" };
const RATE = { read: "read it", reply: "answered", click: "clicked" };
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

export default function AbTestPage() {
  const [data, setData] = useState<Data | null>(null);
  const [f, setF] = useState({ a: "", b: "", percent: 20, hours: 4, by: "read" });
  const [busy, setBusy] = useState("");
  const load = useCallback(() => call<Data>("/api/ab-tests").then(setData).catch((e) => toast.error(e.message)), []);
  useEffect(() => { load(); const t = setInterval(() => !document.hidden && load(), 30_000); return () => clearInterval(t); }, [load]);
  const a = data?.saved.find((s) => s._id === f.a), b = data?.saved.find((s) => s._id === f.b);
  const people = a?.totalMessages || 0, each = Math.max(5, Math.round((people * f.percent) / 200));
  const start = async () => {
    if (!window.confirm(`Send now to ${each * 2} people? ${each} get version A and ${each} get version B. After ${f.hours} hours the better one goes to the other ${people - each * 2} by itself.`)) return;
    setBusy("start");
    try { await call("/api/ab-tests", "POST", f); toast.success("The test has started"); setF({ ...f, a: "", b: "" }); await load(); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const choose = async (t: Test, winner: "a" | "b") => {
    if (!window.confirm(`Send version ${winner.toUpperCase()} to the other ${t.rest} people now?`)) return;
    setBusy(t._id);
    try { await call("/api/ab-tests", "PATCH", { id: t._id, winner }); toast.success("The rest is being sent"); } catch (e) { toast.error((e as Error).message); }
    await load();
    setBusy("");
  };
  const options = (skip: string) => <><option value="">Choose a saved campaign</option>{data?.saved.filter((s) => s._id !== skip).map((s) => <option key={s._id} value={s._id}>{s.name} ({s.totalMessages} people)</option>)}</>;
  return (
    <Shell loading={!data}>
      {data && (
        <>
          <PageHeader icon={FlaskConical} title="Campaign Test (A/B)" description="Send two versions to a few people. The better one goes to everyone else by itself." />
          <section className={`${card} space-y-4`}>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700"><li><Link href="/campaigns/create" className="font-semibold text-emerald-700 underline">Make version A</Link> with all your people and save it. Don&apos;t start it.</li><li>In <Link href="/campaigns/list" className="font-semibold text-emerald-700 underline">Campaign Lists</Link>, copy it, choose another template or text, and save it as version B.</li><li>Choose both here.</li></ol>
            <form onSubmit={(e) => { e.preventDefault(); start(); }} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2"><label className={label}>Version A<select value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} className={field}>{options(f.b)}</select></label><label className={label}>Version B<select value={f.b} onChange={(e) => setF({ ...f, b: e.target.value })} className={field}>{options(f.a)}</select></label></div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className={label}>People in the test<select value={f.percent} onChange={(e) => setF({ ...f, percent: Number(e.target.value) })} className={field}>{[10, 20, 30, 40, 50].map((n) => <option key={n} value={n}>{n}%</option>)}</select></label>
                <label className={label}>Choose the winner after<select value={f.hours} onChange={(e) => setF({ ...f, hours: Number(e.target.value) })} className={field}>{[1, 2, 4, 8, 12, 24, 48].map((n) => <option key={n} value={n}>{n} hour{n > 1 ? "s" : ""}</option>)}</select></label>
                <label className={label}>The better one is the one where<select value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })} className={field}>{Object.entries(BY).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
              </div>
              {a && b && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{a.totalMessages !== b.totalMessages ? "Both versions must have the same people." : people < 20 ? "A test needs at least 20 people." : `${each} people get A, ${each} get B, and ${people - each * 2} wait for the winner. Every person gets only one message, at the normal price.`}</p>}
              <button disabled={!a || !b || people < 20 || a.totalMessages !== b.totalMessages || !!busy} className={mainBtn}>{busy === "start" ? <Loader2 size={15} className="animate-spin" /> : <FlaskConical size={15} />} Start the test</button>
            </form>
          </section>
          {data.tests.map((t) => {
            const open = !t.sentRest && t.status !== "deciding";
            return (
              <section key={t._id} className={card}>
                <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-bold">{t.name}</h2><span className="text-sm text-slate-600">{t.status === "done" ? `Version ${t.winner.toUpperCase()} went to the other ${t.rest} people` : t.status === "deciding" ? "Sending the winner" : t.status === "problem" ? "Needs your help" : `Winner chosen ${new Date(t.decideAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`}</span></div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(["a", "b"] as const).map((v) => (
                    <div key={v} className={`rounded-xl border p-4 ${t.winner === v ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}>
                      <p className="flex items-center gap-2 text-sm font-semibold">Version {v.toUpperCase()}{t.winner === v && <Trophy size={15} className="text-emerald-700" aria-label="Winner" />}</p>
                      <p className="text-2xl font-extrabold">{pct(t[v])}</p><p className="text-xs text-slate-600">{RATE[t.by]}</p>
                      {open && <button disabled={!!busy} onClick={() => choose(t, v)} className={`${plainBtn} mt-3 !px-3 !py-1.5`}>Send {v.toUpperCase()} to the rest now</button>}
                    </div>
                  ))}
                </div>
                {t.note && <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.note}</p>}
              </section>
            );
          })}
        </>
      )}
    </Shell>
  );
}
