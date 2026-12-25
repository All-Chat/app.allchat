import mongoose from "mongoose";
import ChatNote from "@/models/ChatNote";
import User from "@/models/User";
import { addAlert } from "@/lib/alerts";
import { teamOf } from "@/lib/assign";
import { pushTo } from "@/lib/push";
import { digits, fail, getChatScope } from "@/lib/chat-scope";

/** Private team notes. These routes never send anything to WhatsApp. */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const phone = digits(body.phone);
    const text = String(body.text || "").trim();
    if (phone.length < 8 || phone.length > 15) return fail("A valid phone number is required");
    if (scope.only && !scope.only.has(phone)) return fail("This chat belongs to another person of your team.", 403);
    if (!text) return fail("Write a note first");
    if (text.length > 2000) return fail("A note can be up to 2,000 characters");
    const note = await ChatNote.create({ tenantId: scope.tenantId, phone, text, authorId: scope.userId, authorName: scope.userName });
    // "@Neha" in a note: Neha is told
    const told = (await teamOf(scope.tenantId)).filter((m) => m.id !== scope.userId && text.toLowerCase().includes(`@${m.name.toLowerCase()}`)).map((m) => m.id);
    if (told.length) {
      const alert = { title: `${scope.userName} needs you in a chat`, text: text.slice(0, 200), link: `/chat?phone=${phone}` };
      await addAlert(told, { key: `mention:${note._id}`, kind: "message", ...alert }, { whatsapp: false }).catch((e) => console.error("[chat/notes] mention:", e?.message));
      await pushTo(told, { title: alert.title, body: alert.text, url: alert.link, tag: `mention:${note._id}` }).catch(() => {});
    }
    return Response.json({
      success: true,
      note: { _id: String(note._id), text, authorName: scope.userName, mine: true, createdAt: note.createdAt },
    });
  } catch (e) {
    console.error("[chat/notes]", e);
    return fail("Could not save the note", 500);
  }
}

/** The writer or the account owner can delete a note. */
export async function DELETE(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!mongoose.isValidObjectId(id)) return fail("Note not found", 404);
    const me = await User.findById(scope.userId).select("parentTenantId").lean<{ parentTenantId?: string }>();
    const filter: Record<string, unknown> = { _id: id, tenantId: scope.tenantId };
    if (me?.parentTenantId) filter.authorId = scope.userId;
    const r = await ChatNote.deleteOne(filter);
    if (!r.deletedCount) return fail("Only the writer or the account owner can delete this note", 403);
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/notes]", e);
    return fail("Could not delete the note", 500);
  }
}
