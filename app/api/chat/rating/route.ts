import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { askRating } from "@/lib/chat-rating";

/** { phone, number, name } asks this customer to rate the chat. */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  try {
    await askRating({
      key: scope.tenantId, phone: t.phone, name: String(b.name || "").slice(0, 100),
      from: { userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token },
      by: { id: scope.userId, personId: scope.personId, name: scope.userName },
    });
    return Response.json({ success: true });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not ask for a rating. Please try again.");
  }
}
