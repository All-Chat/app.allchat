import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fail } from "@/lib/chat-scope";
import { answerReview, businessFail, reviews } from "@/lib/google-business";
import { incrementUsage, limitGuard } from "@/lib/limits";

/** ?login&place: its reviews (&page= for more) */
export async function GET(req: Request) {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, at = { userId, login: q.get("login") || "", place: q.get("place") || "" };
  try {
    return Response.json({ success: true, ...(await reviews(at, q.get("page") || "")) });
  } catch (e) { return businessFail(e); }
}

/** { login, place, review, text }: the answer everybody sees on Google. An empty text takes the answer away. */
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
    await answerReview({ userId, login: String(b.login || ""), place: String(b.place || "") }, String(b.review || ""), text);
    if (text) await incrementUsage(userId, "googleReplies");
    return Response.json({ success: true });
  } catch (e) { return businessFail(e); }
}
