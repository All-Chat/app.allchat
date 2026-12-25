/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import Contact from "@/models/Contact";
import { getActor } from "@/lib/account-key";
import { fail } from "@/lib/chat-scope";
import { duplicateGroups, mergePlan } from "@/lib/contact-merge";
import { getScopeUserIds } from "@/lib/segments";

async function groupsOf(userId: string) {
  const ids = await getScopeUserIds(userId);
  const rows: any[] = await Contact.find({ userId: { $in: ids } }).select("userId phone name email notes tags customFields profilePicUrl createdAt updatedAt").lean();
  return duplicateGroups(rows);
}
const idOf = (g: { userId: string; phone: string }) => `${g.userId}|${g.phone}`;

/** The people who are saved more than once, with a preview of the contact that stays. */
export async function GET() {
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  const groups = await groupsOf(me.userId);
  return Response.json({
    success: true, total: groups.length,
    groups: groups.slice(0, 200).map((g) => {
      const { set } = mergePlan(g);
      return { id: idOf(g), phone: g.phone, result: { name: set.name, email: set.email, tags: set.tags }, contacts: g.contacts.map((c) => ({ phone: c.phone, name: c.name, tags: c.tags || [] })) };
    }),
  });
}

/** { ids: [...] } merges these, { all: true } merges every one. */
export async function POST(req: Request) {
  const forbidden = await rightGuard("contacts");
  if (forbidden) return forbidden;
  const me = await getActor();
  if (!me) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const want = new Set(Array.isArray(b.ids) ? b.ids.map(String) : []);
  const groups = (await groupsOf(me.userId)).filter((g) => b.all === true || want.has(idOf(g)));
  if (!groups.length) return fail("Choose at least one person to merge.");
  let merged = 0, removed = 0;
  for (const g of groups) {
    const plan = mergePlan(g);
    try {
      // First the one that stays gets everything, only then the others go
      const r = await Contact.collection.updateOne({ _id: g.contacts.find((c) => String(c._id) === plan.keepId)._id }, { $set: plan.set });
      if (!r.matchedCount) continue;
      removed += (await Contact.deleteMany({ _id: { $in: plan.removeIds }, userId: g.userId })).deletedCount || 0;
      merged++;
    } catch (e: any) {
      console.error("[contacts] merge:", e?.message);
    }
  }
  return Response.json({ success: true, merged, removed, failed: groups.length - merged });
}
