import { customerInfo, saveCustomer, tagCustomers } from "@/lib/chat-customer";
import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { rightGuard } from "@/lib/rights";

/** ?phone&number: everything about this customer */
export async function GET(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, t = chatTarget(scope, q.get("phone"), q.get("number"));
  if ("error" in t) return fail(t.error!, t.status);
  return Response.json({ success: true, ...(await customerInfo(scope, t.phone, t.number)) });
}

/** { phone, number, name, email, fields, optedOut, pipeline, addTag, removeTag } */
export async function PATCH(req: Request) {
  const no = await rightGuard("contacts");
  if (no) return no;
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  try {
    if (b.addTag || b.removeTag) await tagCustomers(scope, [t.phone], String(b.addTag || b.removeTag), !!b.addTag);
    else await saveCustomer(scope, t.phone, t.number.ownerId, b);
    return Response.json({ success: true, ...(await customerInfo(scope, t.phone, t.number)) });
  } catch (e) { return fail(e instanceof Error ? e.message : "Could not save this. Please try again."); }
}
