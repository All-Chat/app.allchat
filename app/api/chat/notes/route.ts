import mongoose from "mongoose";
import ChatNote from "@/models/ChatNote";
import User from "@/models/User";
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
    if (!text) return fail("Write a note first");
    if (text.length > 2000) return fail("A note can be up to 2,000 characters");
    const note = await ChatNote.create({ tenantId: scope.tenantId, phone, text, authorId: scope.userId, authorName: scope.userName });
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
