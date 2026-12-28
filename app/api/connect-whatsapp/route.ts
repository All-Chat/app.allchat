/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The page /connect-whatsapp, opened with a link from the REST API. No login: the link says which account it is for.
 * GET → who it is for and which Meta app opens;  ?setup=1 → how far the new number is
 * POST { code, wabaId, phoneNumberId, … } → connects the number;  { numberId, pin } → goes on with setting it up
 */
import { readConnectToken } from "@/lib/connect-link";
import { asUser } from "@/lib/integrations/as-user";
import { publicMetaApp } from "@/lib/meta-app";
import { connectDB } from "@/lib/mongodb";
import { planOver } from "@/lib/plan-over";
import User from "@/models/User";

export const runtime = "nodejs";
export const maxDuration = 180;
const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
const FIELDS = ["code", "wabaId", "phoneNumberId", "appId", "businessId", "catalogId", "catalogName"];

async function account(req: Request): Promise<{ user: any; back: string } | Response> {
  const link = await readConnectToken(req.headers.get("x-connect") || "");
  if (!link) return fail("This link is not correct or has ended. Please ask for a new one.", 401);
  await connectDB();
  const user: any = await User.findById(link.userId).lean();
  if (!user || user.accountStatus === "suspended" || planOver(user)) return fail("This account is not active. Please ask the person who sent you the link.", 403);
  return { user, back: link.back };
}
/** Only the answer goes on, never a cookie */
const answer = async (r: Response) => Response.json(await r.json().catch(() => ({ success: false, message: "This did not work. Please try again." })), { status: r.status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: Request) {
  const a = await account(req);
  if (a instanceof Response) return a;
  if (new URL(req.url).searchParams.get("setup")) return answer(await asUser(a.user, "/api/settings/number-setup", req, "GET"));
  return Response.json({ success: true, name: a.user.name || "", back: a.back, app: await publicMetaApp(String(a.user._id)) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const a = await account(req);
  if (a instanceof Response) return a;
  const b: any = await req.json().catch(() => ({}));
  if (b?.numberId) return answer(await asUser(a.user, "/api/settings/number-setup", req, "POST", JSON.stringify({ numberId: b.numberId, pin: b.pin })));
  if (!b?.code) return fail("Meta did not send a code. Please try again.");
  return answer(await asUser(a.user, "/api/settings/embedded-signup", req, "POST", JSON.stringify(Object.fromEntries(FIELDS.filter((k) => b[k]).map((k) => [k, b[k]])))));
}
