import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fail } from "@/lib/chat-scope";
import { BUSINESS_SCOPE, loginsOf } from "@/lib/google-business";
import { BUSINESS_CALLBACK, googleAppForHost } from "@/lib/google-oauth";
import { googleAuthUrl, signState } from "@/lib/meetings";
import { checkLimit, decrementUsage } from "@/lib/limits";
import { connectDB } from "@/lib/mongodb";
import { hostFromHeaders } from "@/lib/whitelabel";
import GoogleBusiness from "@/models/GoogleBusiness";

/** Nobody needs more, and every page asks all of them. */
const MOST_LOGINS = 20;
/** The address of Google's page where the user allows AllChat. */
export async function GET(req: Request) {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const app = await googleAppForHost(hostFromHeaders(req.headers), BUSINESS_CALLBACK);
  if (!app.clientId || !app.clientSecret) return fail("Connecting with Google is not ready yet. Please contact us.", 503);
  // One account is part of the feature, more need the limit. An account that is connected again is not a new one.
  const have = (await loginsOf(userId)).length, { limit } = await checkLimit(userId, "googleAccounts");
  const again = new URL(req.url).searchParams.has("again");
  if (!again && have && (have >= MOST_LOGINS || (limit !== -1 && have >= Math.max(1, limit)))) return fail(`You can connect ${have} Google ${have === 1 ? "account" : "accounts"}. Please ask your admin for more.`, 429);
  return Response.json({ success: true, url: googleAuthUrl(app, app.redirectUri, signState(String(userId), "business"), [BUSINESS_SCOPE], true) });
}

/**
 * ?login: forgets one Google account. AllChat's access is not taken back at Google itself: that would also end Google Sheets,
 * which uses the same Google app. The page tells where to do that.
 */
export async function DELETE(req: Request) {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  await connectDB();
  const id = new URL(req.url).searchParams.get("login") || "";
  const r = await GoogleBusiness.updateOne({ userId, "logins.id": id }, { $pull: { logins: { id } } });
  if (r.modifiedCount) await decrementUsage(userId, "googleAccounts");
  return Response.json({ success: true });
}
