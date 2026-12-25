"use client";

import { useCallback, useEffect, useState } from "react";
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing } from "lucide-react";
import { toast } from "react-toastify";
import { startWhatsAppCall } from "@/components/calls/CallWindow";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, plainBtn } from "@/components/ui/Shell";
import Switch from "@/components/ui/Switch";

type Row = { _id: string; phone: string; phoneNumberId: string; name: string; direction: "in" | "out"; status: string; byName: string; seconds: number; createdAt: string };
type Data = { success: boolean; calls: Row[]; canCall: boolean; canEdit: boolean; numbers: { id: string; name: string; on: boolean }[] };
const long = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const words = (r: Row) => r.status === "ended" ? long(r.seconds) : r.status === "missed" ? (r.direction === "in" ? "Missed" : "No answer") : r.status === "rejected" ? (r.direction === "in" ? `Rejected by ${r.byName || "your team"}` : "Not taken") : r.status === "answered" ? "Talking now" : "Ringing";

export default function CallsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState("");
  const [show, setShow] = useState<"all" | "missed">("all");
  const load = useCallback(() => call<Data>("/api/calls").then(setData).catch((e) => toast.error(e.message)), []);
  useEffect(() => { load(); const t = setInterval(() => !document.hidden && load(), 15_000); return () => clearInterval(t); }, [load]);
  const turn = async (id: string, on: boolean) => {
    setBusy(id);
    try { await call("/api/calls", "POST", { action: "switch", number: id, on }); toast.success(on ? "Customers can call this number now" : "Calls are off for this number"); await load(); } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const rows = (data?.calls || []).filter((r) => show === "all" || (r.status === "missed" && r.direction === "in"));
  return (
    <Shell loading={!data}>
      {data && (
        <>
          <PageHeader icon={Phone} title="WhatsApp Calls" description="Take calls from customers here in the browser, and call them back." />
          <section className={`${card} space-y-4`}>
            {!data.numbers.length && <p className="text-sm text-slate-600">Add a WhatsApp number in Settings first.</p>}
            {data.numbers.map((n) => <Switch key={n.id} on={n.on} disabled={!data.canEdit || busy === n.id} onChange={(on) => turn(n.id, on)} label={`Calls on ${n.name}`} hint={n.on ? "Customers see the call button in WhatsApp. Keep AllChat open in your browser to hear it ring." : "Customers can't call this number."} />)}
            {!data.canCall && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">You can take calls. Calling customers yourself is not in your plan, because WhatsApp charges those calls by the minute. Ask your admin to allow it.</p>}
            {!data.canEdit && <p className="text-xs text-slate-600">Only the main account can change this.</p>}
          </section>
          <section className={card}>
            <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="mr-auto font-bold">Calls</h2>{(["all", "missed"] as const).map((s) => <button key={s} aria-pressed={show === s} onClick={() => setShow(s)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${show === s ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{s === "all" ? "All" : "Missed"}</button>)}</div>
            {!rows.length && <p className="py-6 text-center text-sm text-slate-600">No calls yet.</p>}
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => {
                const missed = r.status === "missed" && r.direction === "in", Icon = missed ? PhoneMissed : r.direction === "in" ? PhoneIncoming : PhoneOutgoing;
                return (
                  <li key={r._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
                    <Icon size={18} className={missed ? "text-red-600" : "text-emerald-700"} aria-hidden />
                    <span className="min-w-0 flex-1 basis-40"><a href={`/chat?phone=${r.phone}&number=${r.phoneNumberId}`} className="font-semibold text-emerald-700 hover:underline">{r.name || `+${r.phone}`}</a><span className="block text-xs text-slate-600">{r.direction === "in" ? "Called you" : "You called"}{r.byName && r.status !== "rejected" ? `, ${r.byName}` : ""}</span></span>
                    <span className={missed ? "font-semibold text-red-700" : "text-slate-700"}>{words(r)}</span>
                    <span className="text-xs text-slate-600">{new Date(r.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    {data.canCall && data.numbers.some((n) => n.id === r.phoneNumberId && n.on) && <button onClick={() => startWhatsAppCall({ phone: r.phone, number: r.phoneNumberId, name: r.name })} className={`${plainBtn} !px-3 !py-1.5`}><Phone size={14} /> Call</button>}
                  </li>
                );
              })}
            </ul>
          </section>
          <details className={`${card} text-sm text-slate-700`}><summary className="cursor-pointer font-semibold">Calls don&apos;t arrive?</summary>
            <ol className="mt-3 list-decimal space-y-1 pl-5"><li>In the Meta app, open WhatsApp, then Configuration, and switch on the webhook field “calls”. This is done once for all of AllChat, by the admin.</li><li>The number must be on the WhatsApp Cloud API and allowed to use calling by Meta.</li><li>Allow the microphone in your browser, and keep AllChat open.</li></ol>
          </details>
        </>
      )}
    </Shell>
  );
}
