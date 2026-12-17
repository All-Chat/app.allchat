import mongoose from "mongoose";
import SmartQRCustomer from "@/models/SmartQRCustomer";
import SmartQREvent from "@/models/SmartQREvent";
import { loadOwned, json, fail, customerStatus, logEvent } from "@/lib/smartqr";

// Owner: customers + summary numbers.
export async function GET(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const list = await SmartQRCustomer.find({ qr: qr._id }).sort({ lastVisit: -1 }).limit(2000).lean();
    const now = Date.now();
    const customers = list.map((c) => ({
      id: String(c._id), name: c.name || "", phone: c.phone || "", visits: c.visits || 0, stamps: c.stamps || 0,
      totalStamps: c.totalStamps || 0, rewardsRedeemed: c.rewardsRedeemed || 0, firstVisit: c.firstVisit, lastVisit: c.lastVisit,
      status: customerStatus(c, now),
    }));
    const stats = qr.toObject({ flattenMaps: true }).stats || {};
    const daily = stats.daily || {};
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 86400000).toISOString().slice(0, 10);
      days.push({ date: d, scans: daily[d] || 0 });
    }
    const count = (s) => customers.filter((c) => c.status === s).length;
    return json({
      success: true,
      customers,
      summary: {
        scans: stats.scans || 0, today: daily[days[13].date] || 0, people: customers.length,
        new: count("new"), regular: count("regular"), notback: count("notback"),
        stampsGiven: customers.reduce((a, c) => a + c.totalStamps, 0),
        rewardsReady: customers.filter((c) => qr.stamp?.enabled && c.stamps >= qr.stamp.total).length,
        rewardsRedeemed: customers.reduce((a, c) => a + c.rewardsRedeemed, 0),
        clicks: stats.clicks || {}, days,
      },
    });
  } catch (err) {
    console.error("SMARTQR CUSTOMERS:", err);
    return fail("Server error", 500);
  }
}

// Owner actions on one customer: { id, action: "redeem" | "stamp" | "delete" }
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const { id, action } = await req.json().catch(() => ({}));
    if (!mongoose.isValidObjectId(id)) return fail("Bad customer id");
    const c = await SmartQRCustomer.findOne({ _id: id, qr: qr._id });
    if (!c) return fail("Customer not found", 404);
    if (action === "delete") {
      await c.deleteOne();
      await SmartQREvent.deleteMany({ qr: qr._id, customer: c._id });
      return json({ success: true });
    }
    if (action === "redeem") {
      c.stamps = 0;
      c.rewardsRedeemed += 1;
    } else if (action === "stamp") {
      if (c.stamps >= (qr.stamp?.total || 5)) return fail("Card is already full");
      c.stamps += 1;
      c.totalStamps += 1;
      c.lastStampAt = new Date();
    } else return fail("Unknown action");
    await c.save();
    await logEvent({ qr: qr._id, customer: c._id, type: action === "redeem" ? "reward" : "stamp", by: "owner", check: "owner" });
    return json({ success: true });
  } catch (err) {
    console.error("SMARTQR CUSTOMER ACTION:", err);
    return fail("Server error", 500);
  }
}
