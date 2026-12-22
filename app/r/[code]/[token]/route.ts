/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "@/lib/mongodb";
import CampaignReport from "@/models/CampaignReport";
import TrackedButton from "@/models/TrackedButton";
import TrackedLink from "@/models/TrackedLink";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string; token: string }> };

/** Link previews and scanners open links too; those are not clicks by the person. */
const ROBOT = /bot\b|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp\/|telegram|preview|curl\/|wget|python-|headless/i;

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
    const link: any = /^[a-z0-9]{12}$/.test(token) ? await TrackedLink.findOne({ token }).select("target reportId").lean() : null;
    if (link) {
      const ua = req.headers.get("user-agent") || "";
      const prefetch = /prefetch|prerender/i.test(`${req.headers.get("purpose") || ""} ${req.headers.get("sec-purpose") || ""}`);
      if (count && ua && !ROBOT.test(ua) && !prefetch) {
        const now = new Date();
        const click = { $inc: { clicks: 1 }, $set: { lastClickAt: now }, $min: { firstClickAt: now } };
        try {
          // $min keeps a stored null (null sorts before dates), so the first click is set on its own.
          await TrackedLink.updateOne({ _id: link._id, firstClickAt: null }, { $set: { firstClickAt: now } });
          await TrackedLink.updateOne({ _id: link._id }, { $inc: { clicks: 1 }, $set: { lastClickAt: now } });
          if (link.reportId) await CampaignReport.updateOne({ _id: link.reportId }, click, { strict: false });
        } catch (e: any) {
          console.error("[link click]", e?.message);
        }
      }
      return go(link.target);
    }
    const button: any = /^[a-z0-9]{8}$/.test(code) ? await TrackedButton.findOne({ code }).select("target").lean() : null;
    if (button) return go(button.target);
  } catch (e: any) {
    console.error("[link]", e?.message);
    return new Response("This link is not available right now. Please try again in a moment.", { status: 503 });
  }
  return new Response("This link is no longer available.", { status: 404 });
}

export const GET = (req: Request, ctx: Ctx) => open(req, ctx, true);
export const HEAD = (req: Request, ctx: Ctx) => open(req, ctx, false);
