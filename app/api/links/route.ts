/* eslint-disable @typescript-eslint/no-explicit-any */
import ShortLink from "@/models/ShortLink";
import { getActor } from "@/lib/account-key";
import { fail } from "@/lib/chat-scope";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { cleanCode, codeOk, indiaDay, linkTarget, randomCode } from "@/lib/short-links";

export async function GET() {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  const rows: any[] = await ShortLink.find({ key: me.key }).sort({ createdAt: -1 }).limit(1000).lean();
  const week = Array.from({ length: 7 }, (_, i) => indiaDay(new Date(Date.now() - (6 - i) * 86400_000)));
  return Response.json({
    success: true,
    links: rows.map((l) => ({ _id: String(l._id), code: l.code, title: l.title, target: l.target, on: l.on, clicks: l.clicks, lastClickAt: l.lastClickAt, createdAt: l.createdAt, week: week.map((d) => l.days?.[d] || 0) })),
  });
}

/** { target, code?, title? } */
export async function POST(req: Request) {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const target = linkTarget(b.target);
  if (!target) return fail("Enter a full link, like https://example.com/offer. A link that is already short can't be used.");
  const own = cleanCode(b.code);
  if (own && !codeOk(own)) return fail("The ending needs 3 to 40 letters or numbers. You can use - between them.");
  const blocked = await limitGuard(me.ownerId, "shortLinks");
  if (blocked) return blocked;
  for (let i = 0; i < 5; i++) {
    try {
      const l: any = await ShortLink.create({ key: me.key, createdBy: me.userId, code: own || randomCode(), target, title: String(b.title || "").trim().slice(0, 80) });
      await incrementUsage(me.ownerId, "shortLinks");
      return Response.json({ success: true, code: l.code });
    } catch (e: any) {
      if (e?.code !== 11000) throw e;
      if (own) return fail("This ending is already taken. Please choose another one.", 409);
    }
  }
  return fail("Could not make a link. Please try again.", 500);
}
