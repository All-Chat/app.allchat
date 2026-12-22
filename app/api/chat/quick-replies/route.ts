import mongoose from "mongoose";
import QuickReply from "@/models/QuickReply";
import { fail, getChatScope } from "@/lib/chat-scope";

const MAX = 200;

export async function GET() {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const replies = await QuickReply.find({ tenantId: scope.tenantId }).sort({ title: 1 }).select("title text").lean();
    return Response.json({ success: true, replies });
  } catch (e) {
    console.error("[chat/quick-replies]", e);
    return fail("Could not load quick replies", 500);
  }
}

/** Create, or update when `id` is given. */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const text = String(body.text || "").trim();
    const title = String(body.title || "").trim() || text.slice(0, 40);
    if (!text) return fail("Write the reply text first");
    if (text.length > 4000 || title.length > 60) return fail("Keep the name under 60 and the text under 4,000 characters");

    if (body.id) {
      if (!mongoose.isValidObjectId(body.id)) return fail("Quick reply not found", 404);
      const r = await QuickReply.updateOne({ _id: String(body.id), tenantId: scope.tenantId }, { $set: { title, text } });
      if (!r.matchedCount) return fail("Quick reply not found", 404);
      return Response.json({ success: true });
    }
    if ((await QuickReply.countDocuments({ tenantId: scope.tenantId })) >= MAX) return fail(`You can save up to ${MAX} quick replies`);
    await QuickReply.create({ tenantId: scope.tenantId, title, text, createdBy: scope.userId });
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/quick-replies]", e);
    return fail("Could not save the quick reply", 500);
  }
}

export async function DELETE(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!mongoose.isValidObjectId(id)) return fail("Quick reply not found", 404);
    await QuickReply.deleteOne({ _id: id, tenantId: scope.tenantId });
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/quick-replies]", e);
    return fail("Could not delete the quick reply", 500);
  }
}
