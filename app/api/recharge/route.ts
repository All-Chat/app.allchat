/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { askWhom, underReseller } from "@/lib/ask-whom";
import { connectDB } from "@/lib/mongodb";
import { billingProfile, sellerReady } from "@/lib/bills";
import { couponOf, findCoupon, forBuyer } from "@/lib/coupons";
import { accessOf, lastBuyer, MAX_RECHARGE, minOf, payerOf, readBuyer, settleRecharge, signatureOk, startRecharge, tooManyTries } from "@/lib/recharge";
import RechargeOrder from "@/models/RechargeOrder";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

async function me(): Promise<any | null> {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  await connectDB();
  return User.findById(session.user.id).select("name parentTenantId resellerId isReseller rechargeAccess minRecharge accountStatus balance billTo kyc loginEmail").lean();
}

const BILLS = 10;
/** The account's own bills, newest first, and if there are older ones. */
async function billsOf(userId: string, skip: number) {
  const rows = await RechargeOrder.find({ userId, status: "paid", billNo: { $gt: "" } }).sort({ paidAt: -1 }).skip(skip).limit(BILLS + 1).select("orderId billNo amount total paidAt kind plan.name").lean();
  return { bills: rows.slice(0, BILLS), more: rows.length > BILLS };
}

/** May this account add balance, and how much? With ?older=<n> only its bills after the first n. */
export async function GET(req: Request) {
  const user = await me();
  if (!user) return fail("Unauthorized", 401);
  const older = Number(new URL(req.url).searchParams.get("older"));
  if (older > 0) return Response.json({ success: true, ...(await billsOf(String(user._id), Math.min(100_000, Math.floor(older)))) });
  const profile = await billingProfile();
  // Without AllChat's company details there can be no bill, so nobody can pay yet
  const access = sellerReady(profile) ? accessOf(user) : "hide";
  return Response.json({ success: true, access, ask: access === "hide" && !user.parentTenantId && underReseller(user) ? askWhom(user) : "", min: minOf(user), max: MAX_RECHARGE, gstPercent: profile?.gstPercent ?? 18, buyer: lastBuyer(user), ...(await billsOf(String(user._id), 0)) });
}

/** Is this coupon good for adding balance? { code } */
export async function PATCH(req: Request) {
  const user = await me();
  if (!user) return fail("Unauthorized", 401);
  if (accessOf(user) !== "show") return fail(`You can't add balance here. Please ask ${askWhom(user)}.`, 403);
  const c = await findCoupon((await req.json().catch(() => ({}))).code, String(user._id), { balance: true });
  return typeof c === "string" ? fail(c) : Response.json({ success: true, coupon: forBuyer(c) });
}

/** Start a payment: { amount, buyer, coupon?: { code, tag } } */
export async function POST(req: Request) {
  const user = await me();
  if (!user) return fail("Unauthorized", 401);
  if (accessOf(user) !== "show" || user.accountStatus === "suspended") return fail(`You can't add balance here. Please ask ${askWhom(user)}.`, 403);
  if (!sellerReady(await billingProfile())) return fail("Adding balance is not ready yet. Please ask your admin.", 503);
  const { amount: raw, buyer: rawBuyer, coupon: rawCoupon } = await req.json().catch(() => ({}));
  const amount = Number(raw);
  if (!Number.isInteger(amount) || amount < minOf(user) || amount > MAX_RECHARGE)
    return fail(`Enter a full amount from ₹${minOf(user).toLocaleString("en-IN")} to ₹${MAX_RECHARGE.toLocaleString("en-IN")}`);
  if (await tooManyTries(String(user._id))) return fail("Too many tries. Please wait an hour.", 429);
  const buyer = readBuyer(rawBuyer);
  if (typeof buyer === "string") return fail(buyer);
  const coupon = await couponOf(rawCoupon, String(user._id), { balance: true });
  if (typeof coupon === "string") return fail(coupon);
  await User.updateOne({ _id: user._id }, { $set: { billTo: buyer } });
  try {
    return Response.json({ success: true, prefill: payerOf(user, buyer.name), ...(await startRecharge(user, amount, buyer, undefined, coupon)) });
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
