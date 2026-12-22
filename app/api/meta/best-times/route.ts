/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, requirePage } from "@/lib/meta-social";

export const runtime = "nodejs";

/**
 * When an Instagram account's followers are online, by hour.
 * Meta reports these hours in Pacific Time; we return UTC hours so the browser can show local times.
 */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/publish", "/social/insights");
  const acc = await getAccount(actor.ownerId, String(new URL(req.url).searchParams.get("accountId")));
  if (acc.platform !== "instagram") return Response.json({ hours: [] });
  try {
    const r = await graph(`/${acc.accountId}/insights`, { token: accountToken(acc), params: { metric: "online_followers", period: "lifetime" } });
    const values: any[] = r.data?.[0]?.values || [];
    const latest = values.filter((v) => v?.value && Object.keys(v.value).length).pop();
    if (!latest) return Response.json({ hours: [] });
    // Pacific Time offset for the day Meta measured (UTC−8, or UTC−7 in summer)
    const day = new Date(latest.end_time || Date.now());
    const ptOffset = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "shortOffset" }).formatToParts(day).find((p) => p.type === "timeZoneName")?.value || "GMT-8";
    const off = -Number(ptOffset.replace("GMT", "") || -8);
    const hours = Object.entries<number>(latest.value).map(([h, n]) => ({ utcHour: (Number(h) + off + 24) % 24, followers: Number(n) || 0 }));
    return Response.json({ hours: hours.sort((a, b) => a.utcHour - b.utcHour) });
  } catch {
    return Response.json({ hours: [] }); // needs 100+ followers
  }
});
