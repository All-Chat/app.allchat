/** Admin Panel → Setup → Menu order (AllChat admin only). */
import { bottomLinks, categories, topLinks } from "@/components/navConfig";
import { cleanOrder } from "@/lib/menu-order";
import { connectDB } from "@/lib/mongodb";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import BillingProfile from "@/models/BillingProfile";

async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}
export async function GET() {
  const no = await denied();
  if (no) return no;
  const p = await BillingProfile.findById("allchat").select("menuOrder").lean<{ menuOrder?: unknown }>();
  return Response.json({ success: true, order: p?.menuOrder || null });
}
/** { order } or { order: null } = the usual order */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const b = await req.json().catch(() => null);
  if (!b || !("order" in b)) return Response.json({ success: false, message: "Nothing to save" }, { status: 400 });
  const order = b.order === null ? null : cleanOrder(b.order, { top: topLinks, categories, bottom: bottomLinks });
  await BillingProfile.updateOne({ _id: "allchat" }, { $set: { menuOrder: order } }, { upsert: true });
  return Response.json({ success: true, order });
}
