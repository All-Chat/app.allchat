/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, requirePage } from "@/lib/meta-social";

export const runtime = "nodejs";

/**
 * Account insights for the last N days (7, 14 or 28).
 * Meta renames and retires metrics now and then, so each one is asked for on its own
 * and any that Meta refuses is simply left out.
 */
const FB_SERIES = [
  { key: "views", metric: "page_media_view", label: "Views" },
  { key: "reach", metric: "page_total_media_view_unique", label: "Reach" },
  { key: "engagement", metric: "page_post_engagements", label: "Post engagement" },
  { key: "newFollowers", metric: "page_daily_follows_unique", label: "New followers" },
  { key: "pageViews", metric: "page_views_total", label: "Page visits" },
];

const IG_SERIES = [
  { key: "reach", metric: "reach", label: "Reach" },
  { key: "newFollowers", metric: "follower_count", label: "New followers" },
];
const IG_TOTALS = [
  { key: "views", metric: "views", label: "Views" },
  { key: "engaged", metric: "accounts_engaged", label: "Accounts engaged" },
  { key: "interactions", metric: "total_interactions", label: "Interactions" },
  { key: "likes", metric: "likes", label: "Likes" },
  { key: "comments", metric: "comments", label: "Comments" },
  { key: "shares", metric: "shares", label: "Shares" },
  { key: "saves", metric: "saves", label: "Saves" },
  { key: "linkTaps", metric: "profile_links_taps", label: "Profile link taps" },
];

export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/insights");
  const u = new URL(req.url);
  const acc = await getAccount(actor.ownerId, String(u.searchParams.get("accountId")));
  const token = accountToken(acc);
  const days = [7, 14, 28].includes(Number(u.searchParams.get("days"))) ? Number(u.searchParams.get("days")) : 28;
  const until = Math.floor(Date.now() / 1000);
  const since = until - days * 86400;

  const labels: string[] = [];
  for (let i = days - 1; i >= 0; i--) labels.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  const toSeries = (values: any[]) => {
    const map = new Map<string, number>();
    for (const v of values || []) map.set(String(v.end_time).slice(0, 10), Number(typeof v.value === "object" ? Object.values(v.value).reduce((s: number, x: any) => s + Number(x || 0), 0) : v.value || 0));
    // Meta stamps a day's value at the next midnight: shift one day back.
    return labels.map((d) => {
      const next = new Date(new Date(d).getTime() + 86400000).toISOString().slice(0, 10);
      return map.get(next) ?? map.get(d) ?? 0;
    });
  };

  const series: { key: string; label: string; data: number[]; total: number }[] = [];
  const totals: { key: string; label: string; value: number }[] = [];
  const unavailable: string[] = [];

  const defs = acc.platform === "instagram" ? IG_SERIES : FB_SERIES;
  await Promise.all(
    defs.map(async (d) => {
      try {
        const r = await graph(`/${acc.accountId}/insights`, { token, params: { metric: d.metric, period: "day", since, until } });
        const data = toSeries(r.data?.[0]?.values);
        series.push({ key: d.key, label: d.label, data, total: data.reduce((a, b) => a + b, 0) });
      } catch {
        unavailable.push(d.label);
      }
    })
  );

  if (acc.platform === "instagram") {
    await Promise.all(
      IG_TOTALS.map(async (d) => {
        try {
          const r = await graph(`/${acc.accountId}/insights`, { token, params: { metric: d.metric, period: "day", metric_type: "total_value", since, until } });
          totals.push({ key: d.key, label: d.label, value: Number(r.data?.[0]?.total_value?.value || 0) });
        } catch {
          unavailable.push(d.label);
        }
      })
    );
  }

  // Current audience
  let followers = acc.followers || 0;
  try {
    const f = await graph(`/${acc.accountId}`, { token, params: { fields: acc.platform === "instagram" ? "followers_count,media_count" : "followers_count,fan_count" } });
    followers = f.followers_count ?? f.fan_count ?? followers;
  } catch {
    /* keep stored */
  }

  const order = defs.map((d) => d.key);
  series.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  totals.sort((a, b) => IG_TOTALS.findIndex((x) => x.key === a.key) - IG_TOTALS.findIndex((x) => x.key === b.key));
  return Response.json({ platform: acc.platform, days, labels, series, totals, followers, unavailable });
});
