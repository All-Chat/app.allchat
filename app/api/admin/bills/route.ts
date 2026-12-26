/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → Bills (AllChat admin only): company details and every bill. */
import { billQuery } from "@/lib/bill-search";
import { billingProfile, saveProfile, sellerReady } from "@/lib/bills";
import { emailOk, englishOnly, gstinOk } from "@/lib/gst";
import { connectDB } from "@/lib/mongodb";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { rechargeReady } from "@/lib/recharge";
import RechargeOrder from "@/models/RechargeOrder";
import User from "@/models/User";

export const runtime = "nodejs";
const PER_PAGE = 20;
const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

async function denied() {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  return null;
}

export async function GET(req: Request) {
  const no = await denied();
  if (no) return no;
  const params = new URL(req.url).searchParams;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const search = (params.get("q") || "").trim();
  const found: any[] = search ? await User.find({ name: new RegExp(search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }).select("_id").limit(500).lean() : [];
  const query = billQuery(params.get("month") || "", search, found.map((u) => String(u._id)));
  const [p, rows, total, sum] = await Promise.all([
    billingProfile(),
    RechargeOrder.find(query).sort({ paidAt: -1 }).skip((page - 1) * PER_PAGE).limit(PER_PAGE).select("orderId userId billNo amount gst total paidAt buyer.name kind plan.name discount coupon.code coupon.lost").lean<any[]>(),
    RechargeOrder.countDocuments(query),
    RechargeOrder.aggregate([{ $match: query }, { $group: { _id: null, amount: { $sum: "$amount" }, gst: { $sum: "$gst" } } }]),
  ]);
  const users: any[] = await User.find({ _id: { $in: rows.map((r) => r.userId) } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return Response.json({
    success: true,
    seller: p?.seller || {}, gstPercent: p?.gstPercent ?? 18, prefix: p?.prefix || "AC",
    ready: { razorpay: rechargeReady(), seller: sellerReady(p) },
    bills: rows.map((r) => ({ ...r, user: names.get(r.userId) || "Deleted user" })),
    total, page, pages: Math.max(1, Math.ceil(total / PER_PAGE)), sum: { amount: sum[0]?.amount || 0, gst: sum[0]?.gst || 0 },
  });
}

/** { action: "seller", … } */
export async function POST(req: Request) {
  const no = await denied();
  if (no) return no;
  const b = await req.json().catch(() => ({}));
  const t = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

  if (b.action === "seller") {
    const s = { name: t(b.name, 150), gstin: t(b.gstin, 15).toUpperCase(), address: t(b.address, 300), email: t(b.email, 200), phone: t(b.phone, 30), sac: t(b.sac, 8) };
    const gst = Number(b.gstPercent);
    const prefix = t(b.prefix, 4).toUpperCase();
    if (!s.name || !s.address) return fail("Enter your company name and address");
    if (!gstinOk(s.gstin)) return fail("This GST number is not correct. Please check it.");
    if (!englishOnly(s.name + s.address)) return fail("Please write the name and address in English letters");
    if (s.email && !emailOk(s.email)) return fail("The email address is not correct");
    if (!/^\d{4,8}$/.test(s.sac)) return fail("The service code (SAC) has 4 to 8 numbers");
    if (!(gst >= 0 && gst <= 40)) return fail("Enter the GST percent, for example 18");
    if (!/^[A-Z0-9]{1,4}$/.test(prefix)) return fail("The letters before the bill number can be 1 to 4 letters or numbers");
    await saveProfile({ seller: s, gstPercent: gst, prefix });
    return Response.json({ success: true });
  }
  return fail("Unknown action");
}
