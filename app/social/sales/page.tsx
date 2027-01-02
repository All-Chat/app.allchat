/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BadgeIndianRupee, RotateCcw } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, Toggle, fmtDateTime, fmtMoney, Spinner, EmptyState } from "@/components/meta/MetaUI";

const CHANNEL: Record<string, string> = { whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram" };
const newForm = () => ({ number: "", phone: "", event: "Purchase", value: "", currency: "INR", key: crypto.randomUUID() });

export default function SalesPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const [data, setData] = useState<{ isOwner: boolean; sources: any[]; events: any[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [f, setF] = useState(newForm);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/meta/sales"));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (key: string, method: string, json: any, ok: string) => {
    setBusy(key);
    try {
      await api("/api/meta/sales", { method, json });
      show(ok);
      return true;
    } catch (e: any) {
      show(e.message, "error");
      return false;
    } finally {
      setBusy("");
      load();
    }
  };

  const numbers = (data?.sources || []).filter((s) => s.channel === "whatsapp" && s.enabled);

  return (
    <MetaPage icon={BadgeIndianRupee} title="Sales Tracking" description="Tell Meta which chats became a sale, so your ads find more people who buy." status={status} loading={loading} requireConnection={false}>
      {toast}
      {error && <p role="alert" className={`${card} p-5 text-sm text-rose-600`}>{error}</p>}
      {!data ? (
        !error && <div className="flex justify-center py-12"><Spinner className="h-6 w-6 text-emerald-600" /></div>
      ) : (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className={card}>
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="font-semibold text-slate-900">Where to track</h3>
                <p className="mt-0.5 text-xs text-slate-500">When on, AllChat sends Meta the customer&apos;s chat ID and the amount of the sale. Your privacy policy should say so.{!data.isOwner && " Only the account owner can change this."}</p>
              </div>
              {!data.sources.length ? (
                <EmptyState icon={BadgeIndianRupee} title="Nothing connected yet" text="Connect a WhatsApp number, a Facebook Page or an Instagram account first." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.sources.map((s) => {
                    const key = `${s.channel}:${s.id}`;
                    return (
                      <li key={key} className="flex items-center gap-3 px-5 py-3">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-800">{s.name}</span>
                          <span className="text-xs text-slate-500">{CHANNEL[s.channel]}</span>
                        </span>
                        {busy === key && <Spinner />}
                        <span aria-label={`Track sales of ${s.name}`}>
                          <Toggle on={s.enabled} disabled={!data.isOwner || !!busy} onChange={(v) => run(key, "PATCH", { channel: s.channel, id: s.id, enabled: v }, v ? "Sales tracking is on." : "Sales tracking is off.")} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className={`${card} space-y-3 p-5`}>
              <h3 className="font-semibold text-slate-900">How sales get here</h3>
              <p className="text-sm text-slate-600"><b>WhatsApp:</b> paid and delivered cash orders are sent by themselves, when the customer came from an ad in the last 30 days. Other sales can be added below.</p>
              <p className="text-sm text-slate-600"><b>Messenger and Instagram:</b> open the chat in the <Link href="/social/inbox" className="font-semibold text-emerald-700 underline">Social Inbox</Link> and press &quot;Add a sale or lead&quot;.</p>
              {numbers.length > 0 && (
                <form
                  className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await run("add", "POST", { ...f, number: f.number || numbers[0].id, value: Number(f.value) }, "Meta was told.")) setF(newForm());
                  }}
                >
                  <select value={f.number || numbers[0].id} onChange={(e) => setF({ ...f, number: e.target.value })} aria-label="WhatsApp number" className={input}>
                    {numbers.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                  </select>
                  <input required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Customer's phone with country code" aria-label="Customer's phone" className={input} />
                  <select value={f.event} onChange={(e) => setF({ ...f, event: e.target.value })} aria-label="Sale or lead" className={input}>
                    <option value="Purchase">Sale</option>
                    <option value="LeadSubmitted">Lead</option>
                  </select>
                  {f.event === "Purchase" && (
                    <div className="flex gap-2">
                      <input required type="number" min="0.01" step="any" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} placeholder="Amount" aria-label="Amount" className={input} />
                      <input required maxLength={3} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} aria-label="Currency" className={`${input} w-20`} />
                    </div>
                  )}
                  <button disabled={!!busy} className={`${btn.primary} sm:col-span-2`}>{busy === "add" && <Spinner />} Add WhatsApp sale</button>
                </form>
              )}
            </section>
          </div>

          <section className={card}>
            <h3 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Told to Meta</h3>
            {!data.events.length ? (
              <EmptyState icon={BadgeIndianRupee} title="No sales yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-500">
                    <tr>{["When", "Customer", "Where", "What", "Amount", "Result"].map((h) => <th key={h} className="px-5 py-2 font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.events.map((e) => (
                      <tr key={e._id}>
                        <td className="whitespace-nowrap px-5 py-2.5 text-slate-500">{fmtDateTime(e.at)}</td>
                        <td className="px-5 py-2.5 font-semibold text-slate-800">{e.name}</td>
                        <td className="px-5 py-2.5">{CHANNEL[e.channel]}</td>
                        <td className="px-5 py-2.5">{e.event === "Purchase" ? "Sale" : "Lead"}<span className="block text-xs text-slate-500">{e.label}</span></td>
                        <td className="whitespace-nowrap px-5 py-2.5">{e.value ? fmtMoney(e.value, e.currency) : "—"}</td>
                        <td className="px-5 py-2.5">
                          {e.status === "sent" ? (
                            <span className="text-emerald-700">Sent</span>
                          ) : (
                            <>
                              <span className="block max-w-xs text-xs text-rose-600">{e.error || "Not sent yet"}</span>
                              <button disabled={!!busy} onClick={() => run(e._id, "POST", { retry: e._id }, "Meta was told.")} className={btn.ghost}>{busy === e._id ? <Spinner className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />} Try again</button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </MetaPage>
  );
}
