import { metaRoute, getAccount, accountToken, graph, MetaError, requirePage, requireCan, withPermission } from "@/lib/meta-social";

export const runtime = "nodejs";

const SCOPE = "instagram_manage_upcoming_events";

async function instagram(ownerId: string, id: unknown) {
  const acc = await getAccount(ownerId, String(id));
  if (acc.platform !== "instagram") throw new MetaError("Choose an Instagram account.");
  return { id: acc.accountId, token: accountToken(acc) };
}

/** Meta writes times like 2027-01-30T19:00:00+0000 */
const time = (v: unknown, what: string) => {
  const d = new Date(String(v || ""));
  if (isNaN(d.getTime())) throw new MetaError(`Choose the ${what}.`);
  return d.toISOString().replace(/\.\d+Z$/, "+0000");
};

/** Coming Instagram events (made here or in Ads Manager). ?accountId= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/events");
  const a = await instagram(actor.ownerId, new URL(req.url).searchParams.get("accountId"));
  const r = await withPermission(SCOPE, () => graph(`/${a.id}/upcoming_events`, { token: a.token, params: { fields: "id,title,start_time,end_time", limit: 100 } }));
  return Response.json({ events: r.data || [] });
});

/** Makes an event, or changes one when `id` is sent. { accountId, id?, title, start, end? } */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/social/events");
  await requireCan(actor, "publish");
  const b = await req.json().catch(() => ({}));
  const a = await instagram(actor.ownerId, b.accountId);
  const title = String(b.title || "").trim().slice(0, 100);
  if (!title) throw new MetaError("Give the event a name.");
  const start_time = time(b.start, "start time");
  const end_time = b.end ? time(b.end, "end time") : undefined;
  if (new Date(start_time).getTime() < Date.now()) throw new MetaError("The event must start in the future.");
  if (end_time && new Date(end_time) <= new Date(start_time)) throw new MetaError("The event must end after it starts.");
  if (b.id && !/^\d{3,40}$/.test(String(b.id))) throw new MetaError("That event was not found.", 404);
  const r = await withPermission(SCOPE, () => graph(b.id ? `/${b.id}` : `/${a.id}/upcoming_events`, { token: a.token, method: "POST", body: { title, start_time, end_time } }));
  return Response.json({ success: true, id: r.id });
});
