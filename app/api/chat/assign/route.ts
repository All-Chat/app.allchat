import { assignChats, teamOf } from "@/lib/assign";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { rightGuard } from "@/lib/rights";

/** The team, for choosing a person. */
export async function GET() {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  return Response.json({ success: true, me: scope.userId, team: await teamOf(scope.tenantId) });
}

/** { phone, number, to }: to = a person of the team, "" = nobody */
export async function POST(req: Request) {
  const no = await rightGuard("assign");
  if (no) return no;
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  try {
    return Response.json({ success: true, name: await assignChats(scope.tenantId, [t.phone], String(b.to || ""), scope.userId) });
  } catch (e) { return fail(e instanceof Error ? e.message : "This did not work. Please try again."); }
}
