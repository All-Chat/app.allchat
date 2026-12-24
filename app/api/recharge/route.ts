/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { accessOf, gstPercent, MAX_RECHARGE, minOf, settleRecharge, signatureOk, startRecharge } from "@/lib/recharge";
import RechargeOrder from "@/models/RechargeOrder";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

async function me(): Promise<any | null> {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  await connectDB();
  return User.findById(session.user.id).select("name parentTenantId resellerId rechargeAccess minRecharge accountStatus balance").lean();
}

/** May this account add balance, and how much? */
export async function GET() {
  const user = await me();
  if (!user) return fail("Unauthorized", 401);
  return Response.json({ success: true, access: accessOf(user), min: minOf(user), max: MAX_RECHARGE, gstPercent: gstPercent() });
}

/** Start a payment: { amount } */
export async function POST(req: Request) {
  const user = await me();
  if (!user) return fail("Unauthorized", 401);
  if (accessOf(user) !== "show" || user.accountStatus === "suspended") return fail("You can't add balance here. Please ask your admin.", 403);
  const { amount: raw } = await req.json().catch(() => ({}));
  const amount = Number(raw);
  if (!Number.isInteger(amount) || amount < minOf(user) || amount > MAX_RECHARGE)
    return fail(`Enter a full amount from ₹${minOf(user).toLocaleString("en-IN")} to ₹${MAX_RECHARGE.toLocaleString("en-IN")}`);
  if ((await RechargeOrder.countDocuments({ userId: String(user._id), createdAt: { $gt: new Date(Date.now() - 3600_000) } })) >= 20)
    return fail("Too many tries. Please wait an hour.", 429);
  try {
    return Response.json({ success: true, name: user.name, ...(await startRecharge(user, amount)) });
  } catch (e: any) {
    console.error("[recharge] start:", e?.message);
    return fail("The payment could not be started. Please try again.", 502);
  }
}

/** After the Razorpay window: { razorpay_order_id, razorpay_payment_id, razorpay_signature } */
export async function PUT(req: Request) {
  const user = await me();
  if (!user) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const orderId = String(b.razorpay_order_id || "");
  if (!signatureOk(orderId, String(b.razorpay_payment_id || ""), String(b.razorpay_signature || ""))) return fail("This payment could not be checked.", 400);
  if (!(await RechargeOrder.exists({ orderId, userId: String(user._id) }))) return fail("Payment not found", 404);
  const paid = await settleRecharge(orderId).catch((e: any) => (console.error("[recharge] settle:", e?.message), "waiting"));
  const now: any = await User.findById(user._id).select("balance").lean();
  return Response.json({ success: true, paid: paid === "paid", balance: now?.balance || 0 });
}
