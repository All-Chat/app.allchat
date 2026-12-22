/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Target, Rocket, Search, RefreshCw, ChevronRight, Pencil, Trash2, Check, X, Wallet, Eye, Radio, MousePointerClick, Percent, Coins, Trophy,
  AlertTriangle, ExternalLink, ImageOff, Megaphone, MapPin,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, Toggle, Spinner, EmptyState, fmtNum, fmtMoney, fmtPct } from "@/components/meta/MetaUI";
import { useAdAccount, AdAccountPicker, PresetPicker, OBJECTIVE_LABEL, effective } from "@/components/meta/AdsBar";
import { StatCard } from "@/components/ui/Charts";

export default function AdCampaignsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { act, setAct, account } = useAdAccount(status);
  const [preset, setPreset] = useState("last_30d");
  const [rows, setRows] = useState<any[]>([]);
  const [canManage, setCanManage] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "ACTIVE" | "PAUSED" | "issues">("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [ads, setAds] = useState<Record<string, any[] | "loading">>({});
  const [regions, setRegions] = useState<Record<string, any[]>>({});
  const [goLive, setGoLive] = useState<any | null>(null);
  const [editing, setEditing] = useState<{ id: string; field: "budget" | "name"; value: string } | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const cur = account?.currency || "INR";

  const load = useCallback(async () => {
    if (!act) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api(`/api/meta/ads/campaigns?act=${act}&preset=${preset}`);
      setRows(r.campaigns);
      setCanManage(r.canManage);
      setAds({});
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }, [act, preset]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (id: string, body: any, ok: string) => {
    setWorking(id);
    try {
      await api(`/api/meta/ads/campaigns/${id}`, { method: "PATCH", json: { act, ...body } });
      show(ok);
      await load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const toggle = (c: any, on: boolean) => {
    if (on) setGoLive(c);
    else patch(c.id, { status: "PAUSED" }, `"${c.name}" paused.`);
  };

  const del = async (id: string) => {
    setWorking(id);
    try {
      await api(`/api/meta/ads/campaigns/${id}?act=${act}`, { method: "DELETE" });
      show("Campaign deleted.");
      setDelId(null);
      load();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setWorking(null);
    }
  };

  const expand = async (id: string) => {
    if (expanded === id) return setExpanded(null);
    setExpanded(id);
    if (ads[id]) return;
    setAds((a) => ({ ...a, [id]: "loading" }));
    try {
      const r = await api(`/api/meta/ads/campaigns/${id}?act=${act}&preset=${preset}`);
      setAds((a) => ({ ...a, [id]: r.ads }));
      setRegions((x) => ({ ...x, [id]: r.regions || [] }));
    } catch (e: any) {
      show(e.message, "error");
      setAds((a) => ({ ...a, [id]: [] }));
    }
  };

  const toggleAd = async (campaignId: string, ad: any, on: boolean) => {
    try {
      await api(`/api/meta/ads/campaigns/${ad.id}`, { method: "PATCH", json: { act, level: "ad", status: on ? "ACTIVE" : "PAUSED" } });
      setAds((a) => ({ ...a, [campaignId]: (a[campaignId] as any[]).map((x) => (x.id === ad.id ? { ...x, status: on ? "ACTIVE" : "PAUSED" } : x)) }));
      show(on ? "Ad turned on." : "Ad paused.");
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const shown = useMemo(
    () =>
      rows.filter((c) => {
        if (q && !c.name.toLowerCase().includes(q.toLowerCase())) return false;
        if (filter === "ACTIVE") return c.status === "ACTIVE";
        if (filter === "PAUSED") return c.status === "PAUSED";
        if (filter === "issues") return ["WITH_ISSUES", "DISAPPROVED", "PENDING_BILLING_INFO"].includes(c.effectiveStatus);
        return true;
      }),
    [rows, q, filter]
  );

  const tot = useMemo(() => {
    const t = { spend: 0, impressions: 0, reach: 0, clicks: 0, linkClicks: 0, conversions: 0 };
    for (const c of rows) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += c.metrics[k] || 0;
    return { ...t, ctr: t.impressions ? (t.clicks / t.impressions) * 100 : 0, cpc: t.clicks ? t.spend / t.clicks : 0 };
  }, [rows]);
  const issues = rows.filter((c) => ["WITH_ISSUES", "DISAPPROVED", "PENDING_BILLING_INFO"].includes(c.effectiveStatus)).length;

  return (
    <MetaPage
      icon={Target}
      title="Ad Campaigns"
      description="Your Facebook & Instagram ad campaigns — turn them on or off, change budgets and see results."
      status={status}
      loading={loading}
      need="ads"
      wide
      permission="manageAds"
      actions={
        <>
          {status && <AdAccountPicker status={status} act={act} onChange={setAct} />}
          <PresetPicker value={preset} onChange={setPreset} />
          <button onClick={load} disabled={busy} className={btn.secondary} aria-label="Refresh">
            {busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
          </button>
          <Link href="/meta-ads/create" className={btn.primary}>
            <Rocket className="h-4 w-4" /> New campaign
          </Link>
        </>
      }
    >
      {toast}
      {status && status.adAccounts.length === 0 ? (
        <div className={card}>
          <EmptyState icon={Megaphone} title="No ad accounts" text="Your Facebook login doesn't have access to an ad account. Create one in Meta Business Settings, then refresh in Connected Accounts." />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Amount spent" value={tot.spend} icon={Wallet} tone="emerald" format={(n) => fmtMoney(n, cur)} />
            <StatCard label="Impressions" value={tot.impressions} icon={Eye} tone="sky" format={fmtNum} />
            <StatCard label="Reach" value={tot.reach} icon={Radio} tone="violet" format={fmtNum} hint="sum of campaigns" />
            <StatCard label="Clicks" value={tot.clicks} icon={MousePointerClick} tone="amber" format={fmtNum} />
            <StatCard label="CTR · CPC" value={tot.ctr} icon={Percent} tone="slate" format={(n) => `${n.toFixed(2)}% · ${fmtMoney(tot.cpc, cur)}`} />
            <StatCard label="Results" value={tot.conversions} icon={Trophy} tone="rose" format={fmtNum} hint="leads, purchases, chats" />
          </div>

          {!canManage && (
            <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
              <AlertTriangle className="h-4 w-4" /> Read-only: your Facebook login didn&apos;t allow <b>ads_management</b>, so campaigns can&apos;t be changed from AllChat.
            </p>
          )}

          <section className={card}>
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search campaigns" className={`${input} pl-9`} />
              </div>
              <div className="flex gap-1.5">
                {[
                  ["all", `All · ${rows.length}`],
                  ["ACTIVE", "On"],
                  ["PAUSED", "Off"],
                  ["issues", `Issues${issues ? ` · ${issues}` : ""}`],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    onClick={() => setFilter(v as any)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === v ? "bg-slate-900 text-white" : v === "issues" && issues ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            {err ? (
              <p className="flex items-center gap-2 px-5 py-8 text-sm text-rose-600">
                <AlertTriangle className="h-4 w-4" /> {err}
              </p>
            ) : busy && !rows.length ? (
              <div className="flex justify-center py-16">
                <Spinner className="h-6 w-6 text-emerald-600" />
              </div>
            ) : shown.length === 0 ? (
              <EmptyState
                icon={Target}
                title={rows.length ? "No campaigns match" : "No campaigns yet"}
                text={rows.length ? undefined : "Create your first Facebook & Instagram ad campaign in a few steps."}
                action={!rows.length && <Link href="/meta-ads/create" className={btn.primary}><Rocket className="h-4 w-4" /> Create campaign</Link>}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="w-14 px-4 py-3">On</th>
                      <th className="px-2 py-3">Campaign</th>
                      <th className="px-2 py-3">Budget</th>
                      <th className="px-2 py-3 text-right">Spent</th>
                      <th className="px-2 py-3 text-right">Impr.</th>
                      <th className="px-2 py-3 text-right">Reach</th>
                      <th className="px-2 py-3 text-right">Clicks</th>
                      <th className="px-2 py-3 text-right">CTR</th>
                      <th className="px-2 py-3 text-right">CPC</th>
                      <th className="px-2 py-3 text-right">Results</th>
                      <th className="px-2 py-3 text-right">Cost / result</th>
                      <th className="w-20 px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => {
                      const st = effective(c.effectiveStatus);
                      const budget = c.dailyBudget ?? c.lifetimeBudget;
                      const isEditB = editing?.id === c.id && editing?.field === "budget";
                      const isEditN = editing?.id === c.id && editing?.field === "name";
                      return (
                        <Fragment key={c.id}>
                          <tr className={`border-b border-slate-50 ${working === c.id ? "opacity-50" : ""} hover:bg-slate-50/60`}>
                            <td className="px-4 py-3">
                              <Toggle on={c.status === "ACTIVE"} onChange={(v) => toggle(c, v)} disabled={!canManage || working === c.id} />
                            </td>
                            <td className="max-w-[320px] px-2 py-3">
                              {isEditN ? (
                                <InlineEdit
                                  value={editing!.value}
                                  onChange={(v) => setEditing({ ...editing!, value: v })}
                                  onSave={() => { const v = editing?.value || ""; setEditing(null); patch(c.id, { name: v }, "Renamed."); }}
                                  onCancel={() => setEditing(null)}
                                />
                              ) : (
                                <button onClick={() => expand(c.id)} className="group flex w-full items-start gap-1.5 text-left">
                                  <ChevronRight className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition ${expanded === c.id ? "rotate-90" : ""}`} />
                                  <span className="min-w-0">
                                    <span className="block truncate font-semibold text-slate-800 group-hover:text-emerald-700">{c.name}</span>
                                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                                      <span className={`rounded-full px-1.5 py-px font-semibold ${st.cls}`}>{st.label}</span>
                                      {OBJECTIVE_LABEL[c.objective] || c.objective}
                                      {c.stopTime && <span>· ends {new Date(c.stopTime).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>}
                                    </span>
                                  </span>
                                </button>
                              )}
                            </td>
                            <td className="px-2 py-3">
                              {isEditB ? (
                                <InlineEdit
                                  type="number"
                                  value={editing!.value}
                                  onChange={(v) => setEditing({ ...editing!, value: v })}
                                  onSave={() => { const v = Number(editing?.value); setEditing(null); patch(c.id, { budget: v }, "Budget updated."); }}
                                  onCancel={() => setEditing(null)}
                                />
                              ) : budget != null ? (
                                <button
                                  onClick={() => canManage && setEditing({ id: c.id, field: "budget", value: String(budget) })}
                                  className="group text-left"
                                  title={canManage ? "Change budget" : ""}
                                >
                                  <span className="font-semibold text-slate-800">{fmtMoney(budget, cur)}</span>
                                  <span className="block text-[11px] text-slate-500">
                                    {c.dailyBudget != null ? "per day" : "lifetime"} {canManage && <Pencil className="inline h-2.5 w-2.5 opacity-0 group-hover:opacity-100" />}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">On ad sets</span>
                              )}
                            </td>
                            <Num v={fmtMoney(c.metrics.spend, cur)} strong />
                            <Num v={fmtNum(c.metrics.impressions)} />
                            <Num v={fmtNum(c.metrics.reach)} />
                            <Num v={fmtNum(c.metrics.clicks)} />
                            <Num v={fmtPct(c.metrics.ctr)} />
                            <Num v={c.metrics.clicks ? fmtMoney(c.metrics.cpc, cur) : "—"} />
                            <Num v={fmtNum(c.metrics.conversions)} strong />
                            <Num v={c.metrics.conversions ? fmtMoney(c.metrics.costPerResult, cur) : "—"} />
                            <td className="px-4 py-3">
                              {canManage &&
                                (delId === c.id ? (
                                  <span className="flex items-center gap-1 text-xs">
                                    <button onClick={() => del(c.id)} className="rounded bg-rose-600 px-2 py-1 font-semibold text-white">
                                      Delete
                                    </button>
                                    <button onClick={() => setDelId(null)} className="text-slate-400">
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </span>
                                ) : (
                                  <span className="flex justify-end gap-0.5">
                                    <button onClick={() => setEditing({ id: c.id, field: "name", value: c.name })} className={btn.ghost} title="Rename">
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button onClick={() => setDelId(c.id)} className={`${btn.ghost} hover:text-rose-600`} title="Delete">
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </span>
                                ))}
                            </td>
                          </tr>
                          {expanded === c.id && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={12} className="px-6 py-3">
                                {ads[c.id] === "loading" || !ads[c.id] ? (
                                  <Spinner className="h-4 w-4 text-emerald-600" />
                                ) : (ads[c.id] as any[]).length === 0 ? (
                                  <p className="text-xs text-slate-500">No ads in this campaign.</p>
                                ) : (
                                  <div className="space-y-2">
                                    {(ads[c.id] as any[]).map((ad) => (
                                      <div key={ad.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                                        <Toggle on={ad.status === "ACTIVE"} onChange={(v) => toggleAd(c.id, ad, v)} disabled={!canManage} />
                                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                                          {ad.thumbnail ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={ad.thumbnail} alt="" className="h-full w-full object-cover" />
                                          ) : (
                                            <ImageOff className="m-2.5 h-5 w-5 text-slate-300" />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <p className="truncate text-xs font-semibold text-slate-800">{ad.name}</p>
                                          <p className="truncate text-[11px] text-slate-500">
                                            {ad.adsetName} · <span className={effective(ad.effectiveStatus).cls + " rounded px-1"}>{effective(ad.effectiveStatus).label}</span>
                                          </p>
                                        </div>
                                        <div className="hidden gap-5 text-right text-xs sm:flex">
                                          <Mini k="Spent" v={fmtMoney(ad.metrics.spend, cur)} />
                                          <Mini k="Clicks" v={fmtNum(ad.metrics.clicks)} />
                                          <Mini k="CTR" v={fmtPct(ad.metrics.ctr)} />
                                          <Mini k="Results" v={fmtNum(ad.metrics.conversions)} />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {ads[c.id] !== "loading" && (
                                  <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-slate-100">
                                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                                      <MapPin className="h-3.5 w-3.5 text-emerald-600" /> Where it was shown
                                    </p>
                                    {(regions[c.id] || []).length === 0 ? (
                                      <p className="text-[11px] text-slate-500">No deliveries in this period yet. Once the ads run, the states/regions they were shown in appear here.</p>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5">
                                        {(regions[c.id] || []).slice(0, 12).map((r: any) => (
                                          <span key={r.region} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800" title={`${fmtNum(r.reach)} reached · ${fmtMoney(r.spend, cur)}`}>
                                            {r.region} · {fmtNum(r.impressions)} views · {fmtMoney(r.spend, cur)}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                                <a
                                  href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${account?.accountId}&selected_campaign_ids=${c.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                                >
                                  Open in Meta Ads Manager <ExternalLink className="h-3 w-3" />
                                </a>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {goLive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={() => setGoLive(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <Coins className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Turn on &quot;{goLive.name}&quot;?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Meta will start showing these ads and charging your ad account
              {goLive.dailyBudget != null ? (
                <>
                  {" "}
                  up to <b>{fmtMoney(goLive.dailyBudget, cur)} per day</b>
                </>
              ) : goLive.lifetimeBudget != null ? (
                <>
                  {" "}
                  up to <b>{fmtMoney(goLive.lifetimeBudget, cur)} in total</b>
                </>
              ) : null}
              . Its ad sets and ads will be switched on too.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setGoLive(null)} className={btn.secondary}>
                Keep paused
              </button>
              <button
                onClick={() => {
                  patch(goLive.id, { status: "ACTIVE" }, `"${goLive.name}" is live.`);
                  setGoLive(null);
                }}
                className={btn.primary}
              >
                <Check className="h-4 w-4" /> Yes, go live
              </button>
            </div>
          </div>
        </div>
      )}
    </MetaPage>
  );
}

function Num({ v, strong }: { v: string; strong?: boolean }) {
  return <td className={`whitespace-nowrap px-2 py-3 text-right tabular-nums ${strong ? "font-semibold text-slate-800" : "text-slate-600"}`}>{v}</td>;
}
function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-[10px] text-slate-400">{k}</p>
      <p className="font-semibold text-slate-700">{v}</p>
    </div>
  );
}
function InlineEdit({ value, onChange, onSave, onCancel, type = "text" }: { value: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void; type?: string }) {
  return (
    <span className="flex items-center gap-1">
      <input
        autoFocus
        type={type}
        min={type === "number" ? 1 : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => (e.key === "Enter" ? onSave() : e.key === "Escape" ? onCancel() : null)}
        className="w-full min-w-[90px] rounded-lg border border-emerald-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
      />
      <button onClick={onSave} className="rounded bg-emerald-600 p-1 text-white">
        <Check className="h-3.5 w-3.5" />
      </button>
      <button onClick={onCancel} className="rounded p-1 text-slate-400 hover:bg-slate-100">
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
