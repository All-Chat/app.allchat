/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → Coupons (AllChat admin only) */
import { cleanCoupon, listCoupons } from "@/lib/coupons";
import { connectDB } from "@/lib/mongodb";
import { allPlans } from "@/lib/plans";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import Coupon from "@/models/Coupon";
import CouponUse from "@/models/CouponUse";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
const isId = (v: unknown) => /^[a-f\d]{24}$/i.test(String(v || ""));

async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}
const all = async () => ({ success: true, coupons: await listCoupons(), plans: (await allPlans()).map((p) => ({ id: p.id, name: p.name })) });

/** All coupons, or with ?uses=<id> who used one (the newest 100) */
export async function GET(req: Request) {
  const no = await denied();
  if (no) return no;
  const id = new URL(req.url).searchParams.get("uses");
  if (id === null) return Response.json(await all());
  if (!isId(id)) return fail("Coupon not found", 404);
  const rows: any[] = await CouponUse.find({ couponId: id }).sort({ createdAt: -1 }).limit(100).lean();
  const names = new Map((await User.find({ _id: { $in: rows.map((r) => r.userId).filter(isId) } }).select("name").lean<any[]>()).map((u) => [String(u._id), u.name]));
  return Response.json({ success: true, uses: rows.map((r) => ({ id: r._id, name: names.get(r.userId) || "Deleted user", what: r.what, saved: r.saved, paid: r.payments.length > 0, at: r.createdAt })) });
}

/** Make or change one: { id?, code, percent, plans, balance, … }, or only { id, on } */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const b = await req.json().catch(() => ({}));
  if (b.id && !isId(b.id)) return fail("Coupon not found", 404);
  if (b.id && Object.keys(b).length === 2 && typeof b.on === "boolean") {
    if (!(await Coupon.updateOne({ _id: b.id }, { $set: { on: b.on } })).matchedCount) return fail("Coupon not found", 404);
    return Response.json(await all());
  }
  const c = cleanCoupon(b);
  if (typeof c === "string") return fail(c);
  if (await Coupon.exists({ code: c.code, ...(b.id ? { _id: { $ne: b.id } } : {}) })) return fail(`There is already a coupon ${c.code}`, 409);
  try {
    if (b.id) {
      if (!(await Coupon.updateOne({ _id: b.id }, { $set: c })).matchedCount) return fail("Coupon not found", 404);
    } else await Coupon.create(c);
  } catch (e: any) {
    if (e?.code === 11000) return fail(`There is already a coupon ${c.code}`, 409);
    throw e;
  }
  return Response.json(await all());
}

/** ?id= The payments and bills made with it stay. */
export async function DELETE(req: Request) {
  const no = await denied();
  if (no) return no;
  const id = new URL(req.url).searchParams.get("id");
  if (!isId(id)) return fail("Coupon not found", 404);
  await Coupon.deleteOne({ _id: id });
  return Response.json(await all());
}
