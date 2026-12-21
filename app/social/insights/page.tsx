/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { ChartLine, Users, Eye, Radio, Heart, MessageCircle, Share2, Bookmark, MousePointerClick, TrendingUp, Info, ImageOff, ThumbsUp } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, AccountSelect, Spinner, NoAccounts, fmtNum, timeAgo } from "@/components/meta/MetaUI";
import { AreaChart, ChartCard, StatCard, BarList } from "@/components/ui/Charts";

const ICONS: Record<string, any> = {
  views: Eye, reach: Radio, engagement: Heart, newFollowers: Users, pageViews: MousePointerClick, engaged: Users, interactions: Heart,
  likes: Heart, comments: MessageCircle, shares: Share2, saves: Bookmark, linkTaps: MousePointerClick,
};
const TONES = ["emerald", "sky", "violet", "amber", "rose", "slate"] as const;

export default function InsightsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const accounts = (status?.accounts || []).filter((a) => a.enabled);
  const [accId, setAccId] = useState<string | null>(null);
  const [days, setDays] = useState(28);
  const [data, setData] = useState<any | null>(null);
  const [top, setTop] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!accId && accounts.length) setAccId(accounts[0].id);
  }, [accounts, accId]);

  const load = useCallback(async () => {
    if (!accId) return;
    setBusy(true);
    try {
      const [ins, feed] = await Promise.all([api(`/api/meta/insights?accountId=${accId}&days=${days}`), api(`/api/meta/feed?accountId=${accId}`).catch(() => ({ posts: [] }))]);
      setData(ins);
      setTop([...feed.posts].sort((a: any, b: any) => b.likes + b.comments * 2 + (b.shares || 0) * 3 - (a.likes + a.comments * 2 + (a.shares || 0) * 3)).slice(0, 6));
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }, [accId, days, show]);

  useEffect(() => {
    load();
  }, [load]);

  const half = (arr: number[]) => {
    const h = Math.floor(arr.length / 2);
    const a = arr.slice(0, h).reduce((s, x) => s + x, 0);
    const b = arr.slice(h).reduce((s, x) => s + x, 0);
    return a ? Math.round(((b - a) / a) * 100) : undefined;
  };
  const shortLabels = (data?.labels || []).map((d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" }));
  const acc = accounts.find((a) => a.id === accId);

  return (
    <MetaPage
      icon={ChartLine}
      title="Social Insights"
      description="How your Pages and Instagram accounts are growing."
      status={status}
      loading={loading}
      wide
      actions={
        <div className="flex rounded-xl bg-slate-100 p-1">
          {[7, 14, 28].map((d) => (
            <button key={d} onClick={() => setDays(d)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${days === d ? "bg-white shadow" : "text-slate-500"}`}>
              {d} days
            </button>
          ))}
        </div>
      }
    >
      {toast}
      {accounts.length === 0 ? (
        <NoAccounts />
      ) : (
        <>
          <AccountSelect accounts={accounts} value={accId} onChange={setAccId} />
          {busy && !data ? (
            <div className={`${card} flex justify-center py-20`}>
              <Spinner className="h-6 w-6 text-emerald-600" />
            </div>
          ) : data ? (
            <div className={`space-y-6 transition ${busy ? "opacity-60" : ""}`}>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatCard label="Followers" value={data.followers} icon={Users} tone="emerald" hint="right now" />
                {data.series.slice(0, 3).map((s: any, i: number) => (
                  <StatCard key={s.key} label={s.label} value={s.total} icon={ICONS[s.key] || TrendingUp} tone={TONES[i + 1]} trend={half(s.data)} spark={s.data} hint={`last ${days} days`} />
                ))}
              </div>

              {data.series.length > 0 && (
                <ChartCard title="Day by day" subtitle={`${acc?.name} · last ${days} days`}>
                  <AreaChart labels={shortLabels} series={data.series.slice(0, 3).map((s: any) => ({ name: s.label, data: s.data }))} height={260} />
                </ChartCard>
              )}

              <div className="grid gap-6 lg:grid-cols-2">
                {data.totals.length > 0 && (
                  <ChartCard title="Engagement" subtitle={`Instagram · last ${days} days`}>
                    <BarList items={data.totals.map((t: any) => ({ name: t.label, value: t.value }))} />
                  </ChartCard>
                )}
                {data.series.length > 3 && (
                  <ChartCard title="More numbers" subtitle={`last ${days} days`}>
                    <BarList items={data.series.slice(3).map((s: any) => ({ name: s.label, value: s.total }))} />
                  </ChartCard>
                )}
                <ChartCard title="Top recent posts" subtitle="By likes, comments and shares" className={data.totals.length || data.series.length > 3 ? "" : "lg:col-span-2"}>
                  {top.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">No posts yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {top.map((p) => (
                        <a key={p.id} href={p.permalink} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-slate-50">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                            {p.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.image} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <ImageOff className="m-3.5 h-5 w-5 text-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-slate-800">{p.text || "Post"}</p>
                            <p className="text-xs text-slate-500">{timeAgo(p.createdAt)}</p>
                          </div>
                          <div className="flex gap-3 text-xs font-semibold text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              {acc?.platform === "instagram" ? <Heart className="h-3.5 w-3.5" /> : <ThumbsUp className="h-3.5 w-3.5" />} {fmtNum(p.likes)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MessageCircle className="h-3.5 w-3.5" /> {fmtNum(p.comments)}
                            </span>
                          </div>
                        </a>
                      ))}
                    </div>
                  )}
                </ChartCard>
              </div>

              {data.unavailable?.length > 0 && (
                <p className="flex items-start gap-2 text-xs text-slate-500">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Not available from Meta for this account: {data.unavailable.join(", ")}. Small accounts (under 100 followers) and new
                  Pages often get fewer numbers.
                </p>
              )}
            </div>
          ) : null}
        </>
      )}
    </MetaPage>
  );
}
