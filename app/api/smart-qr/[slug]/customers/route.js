import mongoose from "mongoose";
import SmartQRCustomer from "@/models/SmartQRCustomer";
import SmartQREvent from "@/models/SmartQREvent";
import { loadOwned, json, fail, customerStatus, logEvent, cardFinished } from "@/lib/smartqr";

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
      pendingTasks: (c.tasksDone || []).filter((t) => t.status === "pending").map((t) => t.taskId),
      extra: c.extra || {},
      noNewCard: !!c.noNewCard,
      prize: c.prize?.giftId ? { giftId: c.prize.giftId, name: c.prize.name, at: c.prize.at } : null,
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
        pendingTasks: customers.reduce((a, c) => a + c.pendingTasks.length, 0),
        clicks: stats.clicks || {}, days,
      },
    });
  } catch (err) {
    console.error("SMARTQR CUSTOMERS:", err);
    return fail("Server error", 500);
  }
}

// Owner actions on one customer:
// { id, action: "redeem" | "stamp" | "delete" | "approveTask" | "rejectTask" | "stopNewCard" | "allowNewCard", taskId?, newCard? }
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const { id, action, taskId, newCard } = await req.json().catch(() => ({}));
    if (!mongoose.isValidObjectId(id)) return fail("Bad customer id");
    const c = await SmartQRCustomer.findOne({ _id: id, qr: qr._id });
    if (!c) return fail("Customer not found", 404);
    if (action === "delete") {
      await c.deleteOne();
      await SmartQREvent.deleteMany({ qr: qr._id, customer: c._id });
      return json({ success: true });
    }
    if (action === "stopNewCard" || action === "allowNewCard") {
      c.noNewCard = action === "stopNewCard";
      await c.save();
      return json({ success: true });
    }
    if (action === "approveTask" || action === "rejectTask") {
      const t = (c.tasksDone || []).find((x) => x.taskId === taskId && x.status === "pending");
      if (!t) return fail("Nothing waiting for this task");
      if (action === "rejectTask") {
        t.status = "rejected";
        await c.save();
        return json({ success: true });
      }
      if (c.stamps >= (qr.stamp?.total || 5)) return fail("Their card is already full. Give the reward first.");
      t.status = "approved";
      c.stamps += 1;
      c.totalStamps += 1;
      await c.save();
      const task = (qr.stamp?.tasks || []).find((x) => x.id === taskId);
      await logEvent({ qr: qr._id, customer: c._id, type: "stamp", linkId: task?.linkId, by: "owner", check: "task" });
      return json({ success: true });
    }
    let prizeName;
    if (action === "redeem") {
      prizeName = c.prize?.name;
      c.stamps = 0;
      c.rewardsRedeemed += 1;
      c.prize = undefined;
      if (newCard === false) c.noNewCard = true; // "Give & finish" for this customer
    } else if (action === "stamp") {
      if (cardFinished(qr.stamp, c)) return fail("This customer already finished their card (one card per customer)");
      if (c.stamps >= (qr.stamp?.total || 5)) return fail("Card is already full");
      c.stamps += 1;
      c.totalStamps += 1;
      c.lastStampAt = new Date();
    } else return fail("Unknown action");
    await c.save();
    await logEvent({ qr: qr._id, customer: c._id, type: action === "redeem" ? "reward" : "stamp", by: "owner", check: "owner", prize: prizeName });
    return json({ success: true });
  } catch (err) {
    console.error("SMARTQR CUSTOMER ACTION:", err);
    return fail("Server error", 500);
  }
}
