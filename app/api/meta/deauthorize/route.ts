import { connectDB } from "@/lib/mongodb";
import { parseSignedRequest, readSignedRequest, recordRequest, forgetTokens } from "@/lib/meta-privacy";

export const runtime = "nodejs";

/**
 * Deauthorize callback URL (Meta app → Facebook Login for Business → Settings).
 * Meta calls this when someone removes AllChat from their Facebook "Business integrations".
 */
export async function POST(req: Request) {
  const data = await parseSignedRequest(await readSignedRequest(req));
  if (!data?.user_id) return Response.json({ error: "Invalid signed_request" }, { status: 400 });
  await connectDB();
  await recordRequest("deauthorize", String(data.user_id), async () => ({ ownerIds: await forgetTokens(String(data.user_id), data.appId) }));
  return Response.json({ success: true });
}
