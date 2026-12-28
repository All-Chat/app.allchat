/* eslint-disable @typescript-eslint/no-explicit-any */
import ChatRating from "@/models/ChatRating";
import { fail, getChatScope } from "@/lib/chat-scope";
import { ownNumbers } from "@/lib/number-owners";
import { findLostAnswers } from "@/lib/chat-rating";

/** Ratings of the last `days` days (0 = lifetime): totals, the average of the time before, one line per team member, and the newest ones. */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const asked = new URL(req.url).searchParams.get("days");
  const days = asked === "0" ? 0 : Math.min(365, Math.max(1, Number(asked) || 30));
  const start = days ? new Date(Date.now() - days * 86400_000) : new Date(0), older = new Date(+start - days * 86400_000);
  // Like Live Chat: everything on the numbers of this team, also when another account with the same number asked
  const mine = { $or: [{ key: scope.tenantId }, { phoneNumberId: { $in: await ownNumbers(scope) } }] };
  const match = { ...mine, createdAt: { $gt: start } };
  await findLostAnswers(match).catch((e) => console.error("[ratings] lost answers:", e?.message));
  const [byStars, people, latest, before] = await Promise.all([
    ChatRating.aggregate([{ $match: match }, { $group: { _id: "$stars", n: { $sum: 1 } } }]),
    ChatRating.aggregate([{ $match: { ...match, stars: { $gt: 0 } } }, { $group: { _id: "$askedBy", name: { $last: "$askedByName" }, average: { $avg: "$stars" }, n: { $sum: 1 } } }, { $sort: { average: -1, n: -1 } }, { $limit: 50 }]),
    ChatRating.find(match).sort({ createdAt: -1 }).limit(500).select("phone name phoneNumberId askedBy askedByName stars comment answeredAt createdAt").lean(),
    ChatRating.aggregate([{ $match: { ...mine, createdAt: { $gt: older, $lte: start }, stars: { $gt: 0 } } }, { $group: { _id: null, average: { $avg: "$stars" } } }]),
  ]);
  const count = (n: number) => byStars.find((b: any) => b._id === n)?.n || 0;
  const stars = [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: count(n) }));
  const answered = stars.reduce((a, s) => a + s.count, 0);
  const when = (r: any) => +new Date(r.answeredAt || r.createdAt);
  return Response.json({
    success: true, asked: answered + count(0), answered, average: answered ? stars.reduce((a, s) => a + s.stars * s.count, 0) / answered : 0,
    before: before[0]?.average || 0, stars, people, latest: latest.sort((a: any, b: any) => when(b) - when(a)),
  });
}
