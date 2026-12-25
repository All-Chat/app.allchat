import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fail } from "@/lib/chat-scope";
import { against, type Comparison, joinReviews } from "@/lib/google-business-logic";
import { checkLimit, incrementUsage, limitGuard } from "@/lib/limits";
import { connectDB } from "@/lib/mongodb";
import { businessFail, cleanHome, compareNearby, findBusiness, loadReviews, nearbyReady, type SavedHome } from "@/lib/nearby";
import { STEP_IDS } from "@/lib/rating-steps";
import { paidSearch, searchPrice } from "@/lib/nearby-price";
import GoogleBusiness from "@/models/GoogleBusiness";

export const maxDuration = 60;
const MOST_HOMES = 20;
const homesOf = async (userId: string) => (await GoogleBusiness.findOne({ userId }).select("homes").lean<{ homes?: SavedHome[] }>())?.homes || [];

const state = async (userId: string) => {
  await connectDB();
  const [homes, l, p] = await Promise.all([homesOf(userId), checkLimit(userId, "googleCompare"), searchPrice(userId)]);
  return { success: true, ready: nearbyReady(), homes, left: l.limit === -1 ? -1 : l.remaining, period: l.period, price: p.price };
};

export async function GET() {
  const userId = (await getServerSession(authOptions))?.user?.id;
  return userId ? Response.json(await state(userId)) : fail("Unauthorized", 401);
}

/** { do: "tick", id, step, on } | { do: "reviews", id, more } | { do: "find", q } | { do: "add", home } | { do: "remove", id } | { do: "compare", id, query, km } */
export async function POST(req: Request) {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), id = String(b.id || "");
  try {
    await connectDB();
    if (b.do === "add") {
      const home = cleanHome(b.home), homes = await homesOf(userId);
      if (!home) return fail("Choose your business from the list.");
      if (!homes.some((h) => h.id === home.id)) {
        if (homes.length >= MOST_HOMES) return fail(`You can have ${MOST_HOMES} businesses here. Remove one first.`);
        await GoogleBusiness.updateOne({ userId }, { $push: { homes: { ...home, last: null, history: [], latest: null } } }, { upsert: true });
      }
      return Response.json(await state(userId));
    }
    if (b.do === "remove") {
      await GoogleBusiness.updateOne({ userId }, { $pull: { homes: { id } } });
      return Response.json(await state(userId));
    }
    if (b.do === "tick") {
      if (!STEP_IDS.includes(b.step)) return fail("Not found", 404);
      await GoogleBusiness.updateOne({ userId, "homes.id": id }, b.on === true ? { $addToSet: { "homes.$.done": b.step } } : { $pull: { "homes.$.done": b.step } });
      return Response.json(await state(userId));
    }
    if (b.do === "reviews") {
      const home = (await homesOf(userId)).find((h) => h.id === id), old = home?.latest || null, more = b.more === true;
      if (!home) return fail("Choose your own business first.");
      if (more && !old?.next) return fail("There are no older reviews to load.");
      const blocked = await limitGuard(userId, "googleCompare");
      if (blocked) return blocked;
      const r = await paidSearch(userId, `reviews of ${home.name}`, async () => { const data = await loadReviews(id, more ? old!.next : ""); return { data, empty: !data.list.length }; });
      if (typeof r === "string") return fail(r, 402);
      const { data } = r;
      await GoogleBusiness.updateOne({ userId, "homes.id": id }, { $set: { "homes.$.latest": joinReviews(old, data, more), ...(data.reviews ? { "homes.$.stars": data.stars, "homes.$.reviews": data.reviews } : {}), ...(data.name ? { "homes.$.name": data.name } : {}), ...(data.address ? { "homes.$.address": data.address } : {}) } });
      await incrementUsage(userId, "googleCompare");
      return Response.json({ ...(await state(userId)), paid: r.paid });
    }
    if (b.do !== "find" && b.do !== "compare") return fail("Not found", 404);
    const words = String((b.do === "find" ? b.q : b.query) || "").trim().slice(0, 120), km = Number(b.km);
    if (words.length < 3) return fail("Write at least 3 letters.");
    const home = b.do === "compare" ? (await homesOf(userId)).find((h) => h.id === id) : null;
    if (b.do === "compare" && !home) return fail("Choose your own business first.");
    if (home && ![1, 2, 3, 5, 10, 20].includes(km)) return fail("Choose a distance.");
    const blocked = await limitGuard(userId, "googleCompare");
    if (blocked) return blocked;

    if (!home) {
      const r = await paidSearch(userId, words, async () => { const data = await findBusiness(words); return { data, empty: !data.length }; });
      if (typeof r === "string") return fail(r, 402);
      await incrementUsage(userId, "googleCompare");
      return Response.json({ ...(await state(userId)), found: r.data, paid: r.paid });
    }
    const r = await paidSearch(userId, words, async () => { const data = await compareNearby(home, words, km); return { data, empty: !data.some((x) => !x.mine) }; });
    if (typeof r === "string") return fail(r, 402);
    const last: Comparison = { at: new Date().toISOString(), query: words, km, list: r.data }, a = against(last), mine = a.mine!;
    await GoogleBusiness.updateOne({ userId, "homes.id": id }, {
      $set: { "homes.$.last": last, "homes.$.stars": mine.stars, "homes.$.reviews": mine.reviews },
      $push: { "homes.$.history": { $each: [{ at: last.at, query: words, km, stars: mine.stars, reviews: mine.reviews, position: mine.position, others: a.others, othersStars: a.stars }], $slice: -24 } },
    });
    await incrementUsage(userId, "googleCompare");
    return Response.json({ ...(await state(userId)), paid: r.paid });
  } catch (e) { return businessFail(e); }
}
