/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Gauge, Wallet, Eye, Radio, MousePointerClick, Trophy, Percent, RefreshCw, AlertTriangle, Download } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, Spinner, fmtNum, fmtMoney, fmtPct } from "@/components/meta/MetaUI";
import { useAdAccount, AdAccountPicker, PresetPicker, PRESETS } from "@/components/meta/AdsBar";
import { AreaChart, BarChart, ChartCard, StatCard, DonutChart, BarList } from "@/components/ui/Charts";

const METRICS = [
  ["spend", "Spend"],
  ["impressions", "Impressions"],
  ["reach", "Reach"],
  ["clicks", "Clicks"],
  ["conversions", "Results"],
] as const;

const POS_LABEL: Record<string, string> = {
  feed: "Feed", facebook_reels: "Reels", instagram_reels: "Reels", story: "Stories", instagram_stories: "Stories", facebook_stories: "Stories",
  marketplace: "Marketplace", video_feeds: "Video feeds", right_hand_column: "Right column", search: "Search", instream_video: "In-stream video",
  explore: "Explore", explore_home: "Explore home", profile_feed: "Profile feed", an_classic: "Audience Network", instagram_explore: "Explore",
};

export default function PerformancePage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { act, setAct, account } = useAdAccount(status);
  const [preset, setPreset] = useState("last_30d");
  const [data, setData] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [metric, setMetric] = useState<(typeof METRICS)[number][0]>("spend");
  const [breakdownMetric, setBreakdownMetric] = useState<"spend" | "impressions" | "clicks" | "conversions">("spend");
  const cur = account?.currency || "INR";

  const load = useCallback(async () => {
    if (!act) return;
    setBusy(true);
    setErr(null);
    try {
      setData(await api(`/api/meta/ads/insights?act=${act}&preset=${preset}`));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }, [act, preset]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const t = { spend: 0, impressions: 0, reach: 0, clicks: 0, linkClicks: 0, conversions: 0, leads: 0 };
    for (const d of data?.daily || []) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += d[k] || 0;
    return t;
  }, [data]);

  const daily = data?.daily || [];
  const labels = daily.map((d: any) => new Date(d.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" }));
  const fmt = (k: string, n: number) => (k === "spend" ? fmtMoney(n, cur) : fmtNum(n));

  const exportCsv = () => {
    const head = ["Date", "Spend", "Impressions", "Reach", "Clicks", "Link clicks", "CTR", "CPC", "CPM", "Results", "Leads"];
    const rows = daily.map((d: any) => [d.date, d.spend, d.impressions, d.reach, d.clicks, d.linkClicks, d.ctr.toFixed(2), d.cpc.toFixed(2), d.cpm.toFixed(2), d.conversions, d.leads]);
    const csv = [head, ...rows].map((r) => r.join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `meta-ads-${account?.accountId}-${preset}.csv`;
    a.click();
    show("CSV downloaded.");
  };

  const mapBreak = (rows: any[], label: (k: string) => string) => {
    const merged = new Map<string, number>();
    for (const r of rows) merged.set(label(r.key), (merged.get(label(r.key)) || 0) + (r[breakdownMetric] || 0));
    return [...merged.entries()].map(([name, value]) => ({ name, value })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  };

  const presetLabel = PRESETS.find((p) => p[0] === preset)?.[1];

  return (
    <MetaPage
      icon={Gauge}
      title="Ad Performance"
      description="Spend, reach, clicks and results across your whole ad account."
      status={status}
      loading={loading}
      need="ads"
      wide
      actions={
        <>
          {status && <AdAccountPicker status={status} act={act} onChange={setAct} />}
          <PresetPicker value={preset} onChange={setPreset} />
          <button onClick={load} disabled={busy} className={btn.secondary} aria-label="Refresh">
            {busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
          </button>
          <button onClick={exportCsv} disabled={!daily.length} className={btn.secondary}>
            <Download className="h-4 w-4" /> CSV
          </button>
        </>
      }
    >
      {toast}
      {err ? (
        <p className={`${card} flex items-center gap-2 p-6 text-sm text-rose-600`}>
          <AlertTriangle className="h-4 w-4" /> {err}
        </p>
      ) : !data ? (
        <div className={`${card} flex justify-center py-20`}>
          <Spinner className="h-6 w-6 text-emerald-600" />
        </div>
      ) : (
        <div className={`space-y-6 transition ${busy ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Spent" value={totals.spend} icon={Wallet} tone="emerald" format={(n) => fmtMoney(n, cur)} spark={daily.map((d: any) => d.spend)} />
            <StatCard label="Impressions" value={totals.impressions} icon={Eye} tone="sky" format={fmtNum} spark={daily.map((d: any) => d.impressions)} />
            <StatCard label="Reach (daily sum)" value={totals.reach} icon={Radio} tone="violet" format={fmtNum} spark={daily.map((d: any) => d.reach)} />
            <StatCard label="Clicks" value={totals.clicks} icon={MousePointerClick} tone="amber" format={fmtNum} spark={daily.map((d: any) => d.clicks)} />
            <StatCard
              label="CTR · CPC"
              value={totals.impressions ? (totals.clicks / totals.impressions) * 100 : 0}
              icon={Percent}
              tone="slate"
              format={(n) => `${n.toFixed(2)}% · ${fmtMoney(totals.clicks ? totals.spend / totals.clicks : 0, cur)}`}
            />
            <StatCard
              label="Results"
              value={totals.conversions}
              icon={Trophy}
              tone="rose"
              format={fmtNum}
              hint={totals.conversions ? `${fmtMoney(totals.spend / totals.conversions, cur)} each` : undefined}
              spark={daily.map((d: any) => d.conversions)}
            />
          </div>

          <ChartCard
            title="Day by day"
            subtitle={presetLabel}
            action={
              <div className="flex flex-wrap gap-1">
                {METRICS.map(([k, l]) => (
                  <button key={k} onClick={() => setMetric(k)} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${metric === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>
                    {l}
                  </button>
                ))}
              </div>
            }
          >
            {daily.length ? (
              <AreaChart labels={labels} series={[{ name: METRICS.find((m) => m[0] === metric)![1], data: daily.map((d: any) => d[metric]) }]} height={260} showLegend={false} />
            ) : (
              <p className="py-12 text-center text-sm text-slate-500">No ad delivery in this period.</p>
            )}
          </ChartCard>

          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-700">Breakdowns by</span>
            {(["spend", "impressions", "clicks", "conversions"] as const).map((k) => (
              <button key={k} onClick={() => setBreakdownMetric(k)} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${breakdownMetric === k ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                {k === "conversions" ? "results" : k}
              </button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-4">
            <ChartCard title="Facebook vs Instagram">
              <DonutChart
                data={mapBreak(data.platforms, (k) => (k === "facebook" ? "Facebook" : k === "instagram" ? "Instagram" : k === "audience_network" ? "Audience Network" : k === "messenger" ? "Messenger" : k))}
                centerLabel={breakdownMetric}
                centerValue={fmt(breakdownMetric, (data.platforms || []).reduce((s: number, r: any) => s + (r[breakdownMetric] || 0), 0))}
              />
            </ChartCard>
            <ChartCard title="Placements" className="xl:col-span-1">
              <BarList items={mapBreak(data.positions, (k) => POS_LABEL[k] || k.replace(/_/g, " ")).slice(0, 8)} valueFormat={(n) => fmt(breakdownMetric, n)} />
            </ChartCard>
            <ChartCard title="Age">
              <BarChart
                labels={(data.age || []).map((r: any) => r.key)}
                series={[{ name: breakdownMetric, data: (data.age || []).map((r: any) => r[breakdownMetric] || 0) }]}
                height={200}
              />
            </ChartCard>
            <ChartCard title="Gender">
              <DonutChart data={mapBreak(data.gender, (k) => (k === "male" ? "Men" : k === "female" ? "Women" : "Unknown"))} size={160} />
            </ChartCard>
          </div>

          <ChartCard title="Where your ads were shown" subtitle="By state / region — confirms delivery matches your locations">
            {(data.regions || []).length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No deliveries in this period.</p>
            ) : (
              <BarList items={mapBreak(data.regions, (k) => k || "Unknown").slice(0, 15)} valueFormat={(n) => fmt(breakdownMetric, n)} />
            )}
          </ChartCard>

          <ChartCard title="Daily table" subtitle="Click CSV to download">
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-slate-100 text-right text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2 text-left">Date</th>
                    <th>Spent</th>
                    <th>Impr.</th>
                    <th>Reach</th>
                    <th>Clicks</th>
                    <th>CTR</th>
                    <th>CPC</th>
                    <th>CPM</th>
                    <th>Results</th>
                  </tr>
                </thead>
                <tbody>
                  {[...daily].reverse().map((d: any) => (
                    <tr key={d.date} className="border-b border-slate-50 text-right tabular-nums text-slate-600">
                      <td className="py-2 text-left font-medium text-slate-800">{new Date(d.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</td>
                      <td className="font-semibold text-slate-800">{fmtMoney(d.spend, cur)}</td>
                      <td>{fmtNum(d.impressions)}</td>
                      <td>{fmtNum(d.reach)}</td>
                      <td>{fmtNum(d.clicks)}</td>
                      <td>{fmtPct(d.ctr)}</td>
                      <td>{d.clicks ? fmtMoney(d.cpc, cur) : "—"}</td>
                      <td>{fmtMoney(d.cpm, cur)}</td>
                      <td className="font-semibold text-slate-800">{fmtNum(d.conversions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ChartCard>
        </div>
      )}
    </MetaPage>
  );
}
