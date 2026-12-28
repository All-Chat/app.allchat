/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronRight, IndianRupee, Megaphone, MessageCircle, RefreshCw, ShoppingBag, UserPlus, Wallet } from "lucide-react";
import MessageContactButton from "@/components/MessageContactButton";
import { api, btn, card, EmptyState, fmtDateTime, fmtMoney, fmtNum, MetaPage, Spinner, useMetaStatus } from "@/components/meta/MetaUI";
import { StatCard } from "@/components/ui/Charts";

type Money = Record<string, number>;
type Ad = { key: string; name: string; campaign: string; type: string; spend: number | null; currency: string; chats: number; leads: number; buyers: number; orders: number; revenue: Money };
type Person = { id: string; adKey: string; phone: string; name: string; number: string; clickedAt: string; firstText: string; leadIn: string; orders: number; revenue: Money };
type Data = { creditDays: number; note: string; ads: Ad[]; people: Person[]; totalPeople: number };

const RANGES: [number, string][] = [
  [7, "Last 7 days"],
  [30, "Last 30 days"],
  [90, "Last 90 days"],
  [365, "Last 12 months"],
  [0, "Lifetime"],
];

const money = (m: Money) => {
  const parts = Object.entries(m).filter(([, v]) => v > 0);
  return parts.length ? parts.map(([c, v]) => fmtMoney(v, c)).join(" + ") : "—";
};

/** Sales ÷ spend, only when both are in the same currency. */
const roas = (a: Ad) => (a.spend && Object.keys(a.revenue).every((c) => c === a.currency) ? (a.revenue[a.currency] || 0) / a.spend : null);

export default function AdResultsPage() {
  const { status, loading } = useMetaStatus();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [openAd, setOpenAd] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    setBusy(true);
    setErr("");
    try {
      const d = await api<Data>(`/api/meta/ads/results?days=${days}`);
      if (id === latest.current) setData(d);
    } catch (e) {
      if (id === latest.current) setErr(e instanceof Error ? e.message : "Could not load results");
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const ads = data?.ads || [];
  const sum = (k: "chats" | "leads" | "orders") => ads.reduce((s, a) => s + a[k], 0);
  const sales = ads.reduce<Money>((s, a) => {
    for (const [c, v] of Object.entries(a.revenue)) s[c] = (s[c] || 0) + v;
    return s;
  }, {});
  const spend = ads.reduce<Money>((s, a) => {
    if (a.spend) s[a.currency] = (s[a.currency] || 0) + a.spend;
    return s;
  }, {});
  const people = (data?.people || []).filter((p) => !openAd || p.adKey === openAd);
  const adName = (key: string) => ads.find((a) => a.key === key)?.name || "Ad";

  return (
    <MetaPage
      icon={IndianRupee}
      title="Ad to Sale"
      description="See which Facebook or Instagram ad brought each WhatsApp chat, lead and order."
      status={status}
      loading={loading}
      requireConnection={false}
      wide
      actions={
        <>
          <select aria-label="Period" value={days} onChange={(e) => { setDays(Number(e.target.value)); setOpenAd(null); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 focus:border-emerald-400 focus:outline-none">
            {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button onClick={load} disabled={busy} className={btn.secondary} aria-label="Refresh">{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}</button>
        </>
      }
    >
      {err ? (
        <p className={`${card} flex items-center gap-2 p-6 text-sm text-rose-600`}><AlertTriangle className="h-4 w-4" /> {err}</p>
      ) : !data ? (
        <div className={`${card} flex justify-center py-20`}><Spinner className="h-6 w-6 text-emerald-600" /></div>
      ) : !ads.length ? (
        <div className={card}>
          <EmptyState icon={Megaphone} title="No chats from ads yet" text="Run an ad that opens WhatsApp. When someone taps it and sends their first message, the chat appears here. Chats from before this feature was added can't be counted." />
        </div>
      ) : (
        <div className={`space-y-6 ${busy ? "opacity-60" : ""}`}>
          {data.note && <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"><AlertTriangle className="h-4 w-4 shrink-0" /> {data.note}</p>}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <div className={`${card} p-5`}><Wallet className="h-5 w-5 text-slate-400" /><p className="mt-3 text-xs font-semibold text-slate-500">Spent on these ads</p><p className="mt-1 text-xl font-bold text-slate-900">{money(spend)}</p></div>
            <StatCard label="Chats" value={sum("chats")} icon={MessageCircle} tone="sky" format={fmtNum} />
            <StatCard label="Leads" value={sum("leads")} icon={UserPlus} tone="violet" format={fmtNum} />
            <StatCard label="Orders" value={sum("orders")} icon={ShoppingBag} tone="amber" format={fmtNum} />
            <div className={`${card} p-5`}><IndianRupee className="h-5 w-5 text-emerald-500" /><p className="mt-3 text-xs font-semibold text-slate-500">Sales</p><p className="mt-1 text-xl font-bold text-emerald-700">{money(sales)}</p></div>
          </div>

          <div className={`${card} overflow-x-auto`}>
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Ad</th>
                  <th className="px-3 py-3 text-right">Spent</th>
                  <th className="px-3 py-3 text-right">Chats</th>
                  <th className="px-3 py-3 text-right">Leads</th>
                  <th className="px-3 py-3 text-right">Orders</th>
                  <th className="px-3 py-3 text-right">Sales</th>
                  <th className="px-3 py-3 text-right" title="Sales divided by money spent">Return</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {ads.map((a) => {
                  const r = roas(a);
                  return (
                    <tr key={a.key} className={`border-b border-slate-50 ${openAd === a.key ? "bg-emerald-50/60" : ""}`}>
                      <td className="max-w-[320px] px-4 py-3">
                        <p className="truncate font-semibold text-slate-800">{a.name}</p>
                        <p className="truncate text-xs text-slate-500">{a.type === "post" ? "Post" : a.campaign || `Ad ID ${a.key}`}</p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{a.spend === null ? "—" : fmtMoney(a.spend, a.currency)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtNum(a.chats)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtNum(a.leads)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtNum(a.orders)}</td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-emerald-700">{money(a.revenue)}</td>
                      <td className={`px-3 py-3 text-right font-semibold tabular-nums ${r === null ? "text-slate-400" : r >= 1 ? "text-emerald-700" : "text-rose-600"}`}>{r === null ? "—" : `${r.toFixed(1)}x`}</td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setOpenAd(openAd === a.key ? null : a.key)} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline">
                          {openAd === a.key ? "Show all" : "People"} <ChevronRight size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={card}>
            <div className="border-b border-slate-100 px-4 py-3">
              <p className="font-bold text-slate-800">{openAd ? `People from "${adName(openAd)}"` : "People from ads"}</p>
              {data.totalPeople > data.people.length && <p className="text-xs text-slate-500">Showing the latest {fmtNum(data.people.length)} of {fmtNum(data.totalPeople)}.</p>}
            </div>
            <div className="max-h-[560px] divide-y divide-slate-50 overflow-y-auto">
              {people.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate text-sm font-semibold text-slate-800">{p.name || `+${p.phone}`}</p>
                    <p className="truncate text-xs text-slate-500">{p.name && `+${p.phone} · `}{fmtDateTime(p.clickedAt)}{!openAd && ` · ${adName(p.adKey)}`}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700">Chat</span>
                    {p.leadIn && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700">Lead: {p.leadIn}</span>}
                    {p.orders > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{p.orders} order{p.orders > 1 ? "s" : ""} · {money(p.revenue)}</span>}
                  </div>
                  <MessageContactButton phone={p.phone} numberId={p.number} />
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-500">A lead or order is counted for the last ad the person tapped, up to {data.creditDays} days after the tap. Cancelled orders are left out. Spent shows only ads that brought at least one chat.</p>
        </div>
      )}
    </MetaPage>
  );
}
