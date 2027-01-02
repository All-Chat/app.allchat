/* eslint-disable @typescript-eslint/no-explicit-any */
import { metaRoute, getAccount, accountToken, graph, MetaError, requirePage, requireCan, userToken, withPermission } from "@/lib/meta-social";
import type { IMetaSocialAccount } from "@/models/MetaSocialAccount";

export const runtime = "nodejs";

const FIND = "instagram_creator_marketplace_discovery";
const ASK = "instagram_branded_content_ads_brand";

async function instagram(ownerId: string, id: unknown) {
  const acc = await getAccount(ownerId, String(id));
  if (acc.platform !== "instagram") throw new MetaError("Choose an Instagram account.");
  return acc;
}
/** Partnership requests are made by the person, not by the Page */
const personToken = (acc: IMetaSocialAccount) => (acc.igLoginId ? Promise.resolve(accountToken(acc)) : userToken(acc.userId));

/**
 * ?accountId=&list=partners : influencers asked for partnership ads, and what they answered.
 * ?accountId=&q=&username=&country=&min=&max=&interest=&after= : search.
 */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/influencers");
  const p = new URL(req.url).searchParams;
  const acc = await instagram(actor.ownerId, p.get("accountId"));

  if (p.get("list") === "partners") {
    const token = await personToken(acc);
    const r = await withPermission(ASK, () => graph(`/${acc.accountId}/branded_content_ad_permissions`, { token, params: { limit: 100 } }));
    return Response.json({ partners: (r.data || []).map((x: any) => ({ id: String(x.creator_id || ""), username: x.creator_username || "", status: x.permission_status || "" })) });
  }

  const username = (p.get("username") || "").trim().replace(/^@/, "");
  const country = (p.get("country") || "").toUpperCase();
  const interest = p.get("interest") || "";
  const filters = username
    ? { username } // Meta allows no other filter with a username
    : {
        query: (p.get("q") || "").trim().slice(0, 100),
        creator_countries: /^[A-Z]{2}$/.test(country) ? [country] : undefined,
        creator_min_followers: Number(p.get("min")) || undefined,
        creator_max_followers: Number(p.get("max")) || undefined,
        creator_interests: /^[A-Z_]+$/.test(interest) ? [interest] : undefined,
        after: p.get("after"),
      };
  const basic = "id,username,biography,country,profile_picture_url,is_account_verified,email,badges,portfolio_url";
  const find = (fields: string) => graph(`/${acc.accountId}/creator_marketplace_creators`, { token: accountToken(acc), params: { ...filters, limit: 24, fields } });
  const r: any = await withPermission(FIND, () =>
    find(`${basic},insights.metrics(total_followers)`).catch((e) => {
      if (e instanceof MetaError && e.code === 100) return find(basic); // without the follower number
      throw e;
    }),
  );
  return Response.json({
    creators: (r.data || []).map((c: any) => ({
      id: String(c.id),
      username: c.username || "",
      bio: c.biography || "",
      country: c.country || "",
      picture: c.profile_picture_url || "",
      verified: !!c.is_account_verified,
      email: c.email || "",
      badges: Array.isArray(c.badges) ? c.badges : [],
      portfolio: /^https:\/\//.test(c.portfolio_url || "") ? c.portfolio_url : "",
      followers: c.insights?.data?.find((i: any) => i.name === "total_followers")?.total_value?.value ?? null,
    })),
    next: r.paging?.next ? r.paging.cursors?.after || null : null,
  });
});

/** Ask an influencer for permission to make partnership ads, or take that back. { accountId, username } or { accountId, id, revoke: true } */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/influencers");
  await requireCan(actor, "manageAds");
  const b = await req.json().catch(() => ({}));
  const acc = await instagram(actor.ownerId, b.accountId);
  const username = String(b.username || "").trim().replace(/^@/, "");
  const id = String(b.id || "");
  if (b.revoke ? !/^\d{3,40}$/.test(id) : !/^[A-Za-z0-9._]{1,30}$/.test(username)) throw new MetaError("Choose an influencer first.");
  const token = await personToken(acc);
  const body = b.revoke ? { creator_instagram_account: id, revoke: true } : { creator_instagram_username: username };
  await withPermission(ASK, () => graph(`/${acc.accountId}/branded_content_ad_permissions`, { token, method: "POST", body }));
  return Response.json({ success: true });
});
