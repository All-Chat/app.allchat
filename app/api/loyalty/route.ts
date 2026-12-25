/* eslint-disable @typescript-eslint/no-explicit-any */
import { LoyaltyEntry, LoyaltyMember, LoyaltySettings } from "@/models/Loyalty";
import { getActor } from "@/lib/account-key";
import { fail } from "@/lib/chat-scope";
import { givePoints, loyaltySettings, usePoints } from "@/lib/loyalty";
import { fullNumber, numberOk } from "@/lib/phone";
import { wordOf } from "@/lib/word";

const FIELDS = ["on", "rupeesPerPoint", "pointValue", "minUse", "fromOrders", "fromPayments", "notify", "word"] as const;
const view = (s: any) => Object.fromEntries(FIELDS.map((f) => [f, s[f]]));

/** ?phone= the history of one customer; else settings, totals and customers (?q= ?page=) */
export async function GET(req: Request) {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams;
  const phone = (q.get("phone") || "").replace(/\D/g, "");
  if (phone) return Response.json({ success: true, entries: await LoyaltyEntry.find({ key: me.key, phone }).sort({ createdAt: -1 }).limit(100).select("points note byName createdAt").lean() });
  const find = (q.get("q") || "").trim().slice(0, 60), page = Math.max(1, Number(q.get("page")) || 1), size = 25;
  const rx = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), num = find.replace(/\D/g, "");
  const match: any = { key: me.key, ...(find ? { $or: [{ name: { $regex: rx, $options: "i" } }, ...(num.length > 2 ? [{ phone: { $regex: num } }] : [])] } : {}) };
  const [settings, members, count, totals] = await Promise.all([
    loyaltySettings(me.key),
    LoyaltyMember.find(match).sort({ points: -1, _id: 1 }).skip((page - 1) * size).limit(size).select("phone name points earned used updatedAt").lean(),
    LoyaltyMember.countDocuments(match),
    LoyaltyMember.aggregate([{ $match: { key: me.key } }, { $group: { _id: null, members: { $sum: 1 }, points: { $sum: "$points" }, used: { $sum: "$used" } } }]),
  ]);
  return Response.json({ success: true, canEdit: me.isMain, settings: view(settings), members, pages: Math.max(1, Math.ceil(count / size)), totals: { members: totals[0]?.members || 0, points: totals[0]?.points || 0, used: totals[0]?.used || 0 } });
}

export async function PUT(req: Request) {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  if (!me.isMain) return fail("Only the main account can change this.", 403);
  const b = await req.json().catch(() => ({}));
  const rupeesPerPoint = Number(b.rupeesPerPoint), pointValue = Number(b.pointValue), minUse = Number(b.minUse), word = wordOf(b.word);
  if (!(rupeesPerPoint >= 1 && rupeesPerPoint <= 100_000)) return fail("Enter for how many rupees the customer gets 1 point.");
  if (!(pointValue > 0 && pointValue <= 10_000)) return fail("Enter what 1 point is worth in rupees.");
  if (!(Number.isInteger(minUse) && minUse >= 1 && minUse <= 1_000_000)) return fail("Enter how many points can be used at least, 1 or more.");
  if (word.length > 40) return fail("The word is too long.");
  await LoyaltySettings.updateOne({ key: me.key }, { $set: { on: b.on === true, rupeesPerPoint, pointValue, minUse, word, fromOrders: b.fromOrders === true, fromPayments: b.fromPayments === true, notify: b.notify === true } }, { upsert: true });
  return Response.json({ success: true });
}

/** { action: "give" | "use", phone, code, name, points, note } */
export async function POST(req: Request) {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const phone = fullNumber(b.phone, String(b.code || "91")), points = Number(b.points);
  if (!numberOk(phone)) return fail("Please check the phone number.");
  if (!Number.isInteger(points) || points < 1 || points > 1_000_000) return fail("Enter a full number of points, 1 or more.");
  const s = await loyaltySettings(me.key);
  const change = { key: me.key, ownerId: me.ownerId, phone, name: String(b.name || "").trim().slice(0, 100), points, note: String(b.note || "").trim().slice(0, 200) || (b.action === "use" ? "Points used" : "Added by hand"), byName: me.name };
  try {
    if (b.action === "use") {
      if (points < s.minUse) return fail(`At least ${s.minUse} points must be used at once.`);
      return Response.json({ success: true, balance: await usePoints(change) });
    }
    return Response.json({ success: true, balance: await givePoints(change) });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not save the points. Please try again.");
  }
}
