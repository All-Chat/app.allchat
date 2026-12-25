import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fail } from "@/lib/chat-scope";
import { answerReview, places, reviews } from "@/lib/google-reviews";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { friendlyError, ProviderError } from "@/lib/meetings";

const wrong = (e: unknown) => {
  const status = e instanceof ProviderError ? e.status : 0;
  console.error("[google reviews]", (e as Error)?.message);
  return Response.json({ success: false, setup: status === 412, message: friendlyError(e) }, { status: status === 412 ? 412 : 502 });
};

/** Without ?place: the shops. With it: its reviews (&page= for more). */
export async function GET(req: Request) {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, place = q.get("place");
  try {
    return Response.json({ success: true, ...(place ? await reviews(userId, place, q.get("page") || "") : { places: await places(userId) }) });
  } catch (e) { return wrong(e); }
}

/** { place, review, text }: the answer everybody sees on Google. An empty text takes the answer away. */
export async function POST(req: Request) {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), text = String(b.text || "").trim();
  if (text.length > 4000) return fail("Google takes 4000 letters at most.");
  try {
    if (text) {
      const blocked = await limitGuard(userId, "googleReplies");
      if (blocked) return blocked;
    }
    await answerReview(userId, String(b.place || ""), String(b.review || ""), text);
    if (text) await incrementUsage(userId, "googleReplies");
    return Response.json({ success: true });
  } catch (e) { return wrong(e); }
}
