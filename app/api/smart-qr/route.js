import { connectDB } from "@/lib/mongodb";
import SmartQR from "@/models/SmartQR";
import SmartQRCustomer from "@/models/SmartQRCustomer";
import { limitGuard, incrementUsage } from "@/lib/limits";
import { sanitize, newSlug, json, fail, ownerView, currentUser, customerStatus, newCounterSecret } from "@/lib/smartqr";

// List my Smart QRs with quick numbers.
export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return fail("Please log in", 401);
    await connectDB();
    const list = await SmartQR.find({ userId: user.id }).sort({ createdAt: -1 });
    const ids = list.map((q) => q._id);
    const people = await SmartQRCustomer.find({ qr: { $in: ids } }, { qr: 1, visits: 1, lastVisit: 1, stamps: 1 }).lean();
    const today = new Date().toISOString().slice(0, 10);
    const items = list.map((q) => {
      const v = ownerView(q);
      const mine = people.filter((p) => String(p.qr) === String(q._id));
      return {
        ...v,
        logo: v.logo,
        summary: {
          scans: v.stats?.scans || 0,
          today: v.stats?.daily?.[today] || 0,
          people: mine.length,
          regular: mine.filter((c) => customerStatus(c) === "regular").length,
          notback: mine.filter((c) => customerStatus(c) === "notback").length,
          rewardsReady: q.stamp?.enabled ? mine.filter((c) => c.stamps >= q.stamp.total).length : 0,
        },
      };
    });
    return json({ success: true, items });
  } catch (err) {
    console.error("SMARTQR LIST:", err);
    return fail("Server error", 500);
  }
}

// Create a Smart QR for the logged-in user.
export async function POST(req) {
  try {
    const user = await currentUser();
    if (!user) return fail("Please log in", 401);
    const data = sanitize(await req.json().catch(() => ({})));
    if (!data.name) return fail("Please enter your brand or shop name");
    const blocked = await limitGuard(user.id, "smartQrs");
    if (blocked) return blocked;
    await connectDB();
    let slug;
    for (let i = 0; i < 6; i++) {
      slug = newSlug();
      if (!(await SmartQR.exists({ slug }))) break;
    }
    if (data.stamp) data.stamp.counterSecret = newCounterSecret();
    const qr = await SmartQR.create({ ...data, slug, userId: user.id, tenantId: user.tenantId, createdBy: user.id });
    await incrementUsage(user.id, "smartQrs");
    return json({ success: true, slug, data: ownerView(qr) }, 201);
  } catch (err) {
    console.error("SMARTQR CREATE:", err);
    return fail("Could not create Smart QR", 500);
  }
}
