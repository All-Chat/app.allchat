/* eslint-disable @typescript-eslint/no-explicit-any */
import AdReferral from "@/models/AdReferral";
import LeadType from "@/models/LeadType";
import Order from "@/models/Order";
import StoreOrder from "@/models/StoreOrder";
import { CREDIT_DAYS, creditClicks, phoneKey } from "@/lib/ad-referrals";
import { getChatScope } from "@/lib/chat-scope";
import { getConnection, graphAll, metaRoute, unseal } from "@/lib/meta-social";

const DAY = 24 * 60 * 60 * 1000;
const RANGES = [7, 30, 90, 365];
/** Lifetime: Meta shows ad spend of the last 37 months at most */
const LIFETIME = 1120;
const MAX_PEOPLE = 1000;

/** YYYY-MM-DD in India time, the time zone the rest of the dashboard uses. */
const day = (t: number) => new Date(t + 5.5 * 3600_000).toISOString().slice(0, 10);

type AdInfo = { name: string; campaign: string; spend: number; currency: string };

/** Ad names and spend from every connected ad account. Ads Meta doesn't return are simply left out. */
async function readAds(ownerId: string, ids: string[], since: string, until: string): Promise<{ info: Map<string, AdInfo>; note: string }> {
  const info = new Map<string, AdInfo>();
  if (!ids.length) return { info, note: "" };
  const conn: any = await getConnection(ownerId, false);
  if (!conn) return { info, note: "Connect Facebook in Social Media to see ad names and money spent." };
  if (conn.status === "EXPIRED") return { info, note: "Your Facebook login expired. Reconnect it to see ad names and money spent." };
  if (!conn.scopes.includes("ads_read") && !conn.scopes.includes("ads_management")) return { info, note: "Reconnect Facebook and allow ads access to see money spent." };

  const token = unseal(conn.accessToken);
  let failed = 0;
  const jobs: Promise<void>[] = [];
  for (const account of conn.adAccounts) {
    for (let i = 0; i < ids.length; i += 50) {
      jobs.push(
        graphAll(
          `/${account.id}/insights`,
          {
            token,
            params: {
              level: "ad",
              fields: "ad_id,ad_name,campaign_name,spend",
              time_range: { since, until },
              filtering: [{ field: "ad.id", operator: "IN", value: ids.slice(i, i + 50) }],
              limit: 100,
            },
          },
          200,
        )
          .then((rows) => {
            for (const r of rows as any[]) info.set(String(r.ad_id), { name: r.ad_name || "", campaign: r.campaign_name || "", spend: Number(r.spend || 0), currency: account.currency });
          })
          .catch((e) => {
            failed++;
            console.warn(`[ads/results] ${account.id}:`, e?.message);
          }),
      );
    }
  }
  await Promise.all(jobs);
  return { info, note: failed ? "Facebook did not answer for some ad accounts, so some spend may be missing." : "" };
}

/** Ad → chat → lead → order, for chats started in the chosen period. */
export const GET = metaRoute(
  async (actor, req: Request) => {
    const scope = await getChatScope();
    if (!scope) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const asked = new URL(req.url).searchParams.get("days");
    const days = asked === "0" ? LIFETIME : RANGES.includes(Number(asked)) ? Number(asked) : 30;
    const now = Date.now();
    const since = day(now - (days - 1) * DAY);
    const from = new Date(`${since}T00:00:00+05:30`);

    const rows: any[] = await AdReferral.find({ phoneNumberId: { $in: scope.numbers.map((n) => n.phoneNumberId) }, clickedAt: { $gte: from } })
      .sort({ clickedAt: -1 })
      .limit(20000)
      .lean();
    const clicks = rows.map((r) => ({ id: String(r._id), key: phoneKey(r.phone), at: new Date(r.clickedAt).getTime() }));
    const keys = new Set(clicks.map((c) => c.key));
    const known = (p: unknown) => keys.has(phoneKey(p));

    const stringIds = scope.userIds.map(String);
    const [orders, storeOrders, leadTypes, meta]: any[] = rows.length
      ? await Promise.all([
          Order.find({ userId: { $in: scope.userIds }, status: { $ne: "CANCELLED" }, createdAt: { $gte: from } }).select("phone total currency createdAt orderNumber").lean(),
          StoreOrder.find({ userId: { $in: stringIds }, status: { $not: /cancel/i }, placedAt: { $gte: from } }).select("phone total currency placedAt orderNumber").lean(),
          LeadType.aggregate([
            { $match: { userId: { $in: scope.userIds } } },
            { $unwind: "$contacts" },
            { $match: { "contacts.createdAt": { $gte: from } } },
            { $project: { name: 1, phone: "$contacts.phone", at: "$contacts.createdAt" } },
          ]),
          readAds(actor.ownerId, [...new Set(rows.filter((r) => r.sourceType !== "post" && /^\d+$/.test(r.sourceId)).map((r) => String(r.sourceId)))], since, day(now)),
        ])
      : [[], [], [], { info: new Map(), note: "" }];

    const allOrders = [
      ...orders.map((o: any) => ({ phone: o.phone, at: new Date(o.createdAt).getTime(), total: Number(o.total) || 0, currency: o.currency || "INR" })),
      ...storeOrders.map((o: any) => ({ phone: o.phone, at: new Date(o.placedAt).getTime(), total: Number(o.total) || 0, currency: o.currency || "INR" })),
    ].filter((o) => known(o.phone));
    const orderBy = creditClicks(clicks, allOrders);
    const leadBy = creditClicks(clicks, leadTypes.map((l: any) => ({ phone: l.phone, at: new Date(l.at).getTime(), list: l.name })).filter((l: any) => known(l.phone)));

    const add = (m: Record<string, number>, cur: string, n: number) => {
      m[cur] = Math.round(((m[cur] || 0) + n) * 100) / 100;
    };
    const ads = new Map<string, any>();
    const people = rows.map((r) => {
      const id = String(r._id);
      const adKey = r.sourceId || r.headline || "unknown";
      const mine = orderBy.get(id) || [];
      const leads = leadBy.get(id) || [];
      const info: AdInfo | undefined = meta.info.get(String(r.sourceId));
      if (!ads.has(adKey))
        ads.set(adKey, {
          key: adKey,
          name: info?.name || r.headline || r.body?.slice(0, 80) || (r.sourceId ? `Ad ${r.sourceId}` : "Unknown ad"),
          campaign: info?.campaign || "",
          type: r.sourceType === "post" ? "post" : "ad",
          url: r.sourceUrl || "",
          spend: info ? info.spend : null,
          currency: info?.currency || "",
          chatSet: new Set<string>(),
          leadSet: new Set<string>(),
          buyerSet: new Set<string>(),
          orders: 0,
          revenue: {} as Record<string, number>,
        });
      const ad = ads.get(adKey);
      ad.chatSet.add(r.phone);
      if (leads.length) ad.leadSet.add(r.phone);
      if (mine.length) ad.buyerSet.add(r.phone);
      const revenue: Record<string, number> = {};
      for (const o of mine) {
        add(ad.revenue, o.currency, o.total);
        add(revenue, o.currency, o.total);
      }
      ad.orders += mine.length;
      return { id, adKey, phone: r.phone, name: r.name, number: r.phoneNumberId, clickedAt: r.clickedAt, firstText: r.firstText, leadIn: (leads[0] as any)?.list || "", orders: mine.length, revenue };
    });

    const list = [...ads.values()]
      .map(({ chatSet, leadSet, buyerSet, ...a }) => ({ ...a, chats: chatSet.size, leads: leadSet.size, buyers: buyerSet.size }))
      .sort((a, b) => b.orders - a.orders || b.leads - a.leads || b.chats - a.chats);

    return Response.json({ days, creditDays: CREDIT_DAYS, note: meta.note, ads: list, people: people.slice(0, MAX_PEOPLE), totalPeople: people.length });
  },
  { pages: ["/meta-ads/results"] },
);
