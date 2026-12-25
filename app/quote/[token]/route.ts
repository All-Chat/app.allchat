import { connectDB } from "@/lib/mongodb";
import { quoteHtml } from "@/lib/quotes";
import Quotation from "@/models/Quotation";

export const dynamic = "force-dynamic";

/** The full quotation for the customer. The link has a long secret code, so nobody can guess it. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  await connectDB();
  const q = /^[\w-]{20,24}$/.test(token) ? await Quotation.findOne({ token }).lean() : null;
  if (!q) return new Response("This quotation is not available.", { status: 404 });
  return new Response(quoteHtml(q), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}
