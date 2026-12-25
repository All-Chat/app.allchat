import mongoose from "mongoose";
import ShortLink from "@/models/ShortLink";
import { getActor } from "@/lib/account-key";
import { fail } from "@/lib/chat-scope";
import { linkTarget } from "@/lib/short-links";

type Ctx = { params: Promise<{ id: string }> };

async function mine(ctx: Ctx) {
  const me = await getActor();
  const { id } = await ctx.params;
  return me && mongoose.isValidObjectId(id) ? { _id: id, key: me.key } : null;
}

/** { target?, title?, on? } The short link itself never changes, so printed links keep working. */
export async function PATCH(req: Request, ctx: Ctx) {
  const match = await mine(ctx);
  if (!match) return fail("Link not found", 404);
  const b = await req.json().catch(() => ({}));
  const set: Record<string, unknown> = {};
  if ("target" in b) {
    set.target = linkTarget(b.target);
    if (!set.target) return fail("Enter a full link, like https://example.com/offer.");
  }
  if ("title" in b) set.title = String(b.title || "").trim().slice(0, 80);
  if ("on" in b) set.on = b.on === true;
  const r = await ShortLink.updateOne(match, { $set: set });
  return r.matchedCount ? Response.json({ success: true }) : fail("Link not found", 404);
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const match = await mine(ctx);
  if (!match) return fail("Link not found", 404);
  const r = await ShortLink.deleteOne(match);
  return r.deletedCount ? Response.json({ success: true }) : fail("Link not found", 404);
}
