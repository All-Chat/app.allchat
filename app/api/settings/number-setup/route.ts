/* eslint-disable @typescript-eslint/no-explicit-any */
/** The client's own number, right after "Connect with Meta": which steps are done, and doing the rest. */
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { doneSteps, setUpNumber } from "@/lib/number-setup";
import User from "@/models/User";

export const runtime = "nodejs";
export const maxDuration = 180;
const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

const view = (n: any) => ({
  numberId: String(n._id),
  phone: n.displayPhoneNumber || n.name || "",
  steps: doneSteps(n),
  working: !!n.setupLease && new Date(n.setupLease) > new Date(),
  // The client can't fix the details, so the technical reason stays in the admin panel
  failed: n.setupStatus === "FAILED",
  needsPin: /two-step verification PIN/.test(n.registrationError || ""),
  retry: !!n.autoSetup,
});
async function mine(): Promise<{ id: string; numbers: any[] } | null> {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  await connectDB();
  const u: any = await User.findById(session.user.id).select("whatsappNumbers").lean();
  // Only numbers that were set up this way; older ones were done by hand
  return u ? { id: String(u._id), numbers: (u.whatsappNumbers || []).filter((n: any) => !n.sharedFrom && n.source === "embedded_signup" && (n.autoSetup || n.setupTries > 0)) } : null;
}

export async function GET() {
  const me = await mine();
  if (!me) return fail("Unauthorized", 401);
  return Response.json({ success: true, numbers: me.numbers.map(view).filter((n) => !Object.values(n.steps).every(Boolean)) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** { numberId, pin? } */
export async function POST(req: Request) {
  const me = await mine();
  if (!me) return fail("Unauthorized", 401);
  const b: any = await req.json().catch(() => ({}));
  const n = mongoose.isValidObjectId(b.numberId) && me.numbers.find((x) => String(x._id) === String(b.numberId));
  if (!n) return fail("Number not found", 404);
  const pin = String(b.pin || "").trim();
  if (pin && !/^\d{6}$/.test(pin)) return fail("The PIN has 6 digits");
  if (!n.autoSetup) return fail("We are checking this number for you. Please contact us if it takes long.", 409);
  await setUpNumber(me.id, String(n._id), pin);
  const after = (await mine())!.numbers.find((x) => String(x._id) === String(n._id));
  return Response.json({ success: true, number: view(after) });
}
