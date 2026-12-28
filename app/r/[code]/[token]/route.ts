/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "@/lib/mongodb";
import { cardTapUpdate } from "@/lib/card-taps";
import { isPerson } from "@/lib/robots";
import CampaignReport from "@/models/CampaignReport";
import TrackedButton from "@/models/TrackedButton";
import TrackedLink from "@/models/TrackedLink";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string; token: string }> };

function go(target: string) {
  return new Response(null, {
    status: 302,
    headers: { Location: target, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer-when-downgrade", "X-Robots-Tag": "noindex" },
  });
}

async function open(req: Request, ctx: Ctx, count: boolean) {
  const { code, token } = await ctx.params;
  try {
    await connectDB();
    const link: any = /^[a-z0-9]{12}$/.test(token) ? await TrackedLink.findOne({ token }).select("target reportId card label").lean() : null;
    if (link) {
      if (count && isPerson(req)) {
        const now = new Date();
        const click = { $inc: { clicks: 1 }, $set: { lastClickAt: now }, $min: { firstClickAt: now } };
        try {
          // $min keeps a stored null (null sorts before dates), so the first click is set on its own.
          await TrackedLink.updateOne({ _id: link._id, firstClickAt: null }, { $set: { firstClickAt: now } });
          await TrackedLink.updateOne({ _id: link._id }, { $inc: { clicks: 1 }, $set: { lastClickAt: now } });
          if (link.reportId) await CampaignReport.updateOne({ _id: link.reportId }, { ...click, ...(link.card == null ? {} : cardTapUpdate({ card: link.card + 1, button: link.label, kind: "link", at: now })) }, { strict: false });
        } catch (e: any) {
          console.error("[link click]", e?.message);
        }
      }
      return go(link.target);
    }
    const button: any = /^[a-z0-9]{8}$/.test(code) ? await TrackedButton.findOne({ code, kind: { $ne: "code" } }).select("target").lean() : null;
    if (button) return go(button.target);
  } catch (e: any) {
    console.error("[link]", e?.message);
    return new Response("This link is not available right now. Please try again in a moment.", { status: 503 });
  }
  return new Response("This link is no longer available.", { status: 404 });
}

export const GET = (req: Request, ctx: Ctx) => open(req, ctx, true);
export const HEAD = (req: Request, ctx: Ctx) => open(req, ctx, false);
