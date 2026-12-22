import { metaRoute, requirePage } from "@/lib/meta-social";
import { accountDaily, accountBreakdown, DATE_PRESETS } from "@/lib/meta-ads";
import { adContext } from "../_shared";

export const runtime = "nodejs";

/** Day-by-day numbers + breakdowns by platform, placement, age and gender. */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/performance");
  const u = new URL(req.url);
  const { token, account } = await adContext(actor.ownerId, u.searchParams.get("act"));
  const preset = DATE_PRESETS.includes(u.searchParams.get("preset") || "") ? u.searchParams.get("preset")! : "last_30d";
  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
  const [daily, platforms, positions, age, gender, regions] = await Promise.all([
    accountDaily(account.id, token, preset),
    safe(accountBreakdown(account.id, token, preset, "publisher_platform"), []),
    safe(accountBreakdown(account.id, token, preset, "platform_position"), []),
    safe(accountBreakdown(account.id, token, preset, "age"), []),
    safe(accountBreakdown(account.id, token, preset, "gender"), []),
    safe(accountBreakdown(account.id, token, preset, "region"), []),
  ]);
  return Response.json({ account, preset, daily, platforms, positions, age, gender, regions });
});
