/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "@/lib/mongodb";
import { isPerson } from "@/lib/robots";
import { indiaDay } from "@/lib/short-links";
import ShortLink from "@/models/ShortLink";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

async function open(req: Request, ctx: Ctx, count: boolean) {
  try {
    const code = (await ctx.params).code.toLowerCase();
    await connectDB();
    const link: any = /^[a-z0-9-]{3,40}$/.test(code) ? await ShortLink.findOne({ code, on: true }).select("target").lean() : null;
    if (!link) return new Response("This link is no longer available.", { status: 404 });
    if (count && isPerson(req))
      await ShortLink.updateOne({ _id: link._id }, { $inc: { clicks: 1, [`days.${indiaDay()}`]: 1 }, $set: { lastClickAt: new Date() } }, { timestamps: false }).catch((e: any) => console.error("[short link]", e?.message));
    return new Response(null, { status: 302, headers: { Location: link.target, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  } catch (e: any) {
    console.error("[short link]", e?.message);
    return new Response("This link is not available right now. Please try again in a moment.", { status: 503 });
  }
}

export const GET = (req: Request, ctx: Ctx) => open(req, ctx, true);
export const HEAD = (req: Request, ctx: Ctx) => open(req, ctx, false);
