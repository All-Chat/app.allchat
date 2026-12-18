import SmartQR from "@/models/SmartQR";
import SmartQRCustomer from "@/models/SmartQRCustomer";
import { loadQR, json, fail, today, validVisitor, VISIT_GAP_HOURS, logEvent, deviceOf } from "@/lib/smartqr";

const view = (c) => (c ? { name: c.name || "", visits: c.visits, stamps: c.stamps, lastStampAt: c.lastStampAt, rewardsRedeemed: c.rewardsRedeemed, tasksDone: (c.tasksDone || []).map((t) => ({ taskId: t.taskId, status: t.status })), hasDetails: !!(c.detailsAt || c.name), noNewCard: !!c.noNewCard, prize: c.prize?.giftId ? { giftId: c.prize.giftId, name: c.prize.name } : null } : null);

// Public. { visitorId, event: "scan" } or { visitorId, event: "click", linkId }
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const qr = await loadQR(slug);
    if (!qr || qr.active === false) return fail("Not found", 404);
    const { visitorId, event = "scan", linkId } = await req.json().catch(() => ({}));
    if (!validVisitor(visitorId)) return fail("Bad visitor id");

    if (event === "click") {
      if (typeof linkId === "string" && qr.links.some((l) => l.id === linkId)) {
        await SmartQR.updateOne({ _id: qr._id }, { $inc: { [`stats.clicks.${linkId}`]: 1 } });
        const who = await SmartQRCustomer.findOne({ qr: qr._id, visitorId }, { _id: 1 }).lean();
        await logEvent({ qr: qr._id, customer: who?._id, type: "click", linkId, device: deviceOf(req) });
      }
      return json({ success: true });
    }

    await SmartQR.updateOne({ _id: qr._id }, { $inc: { "stats.scans": 1, [`stats.daily.${today()}`]: 1 } });
    const now = new Date();
    let c = await SmartQRCustomer.findOne({ qr: qr._id, visitorId });
    if (!c) {
      c = await SmartQRCustomer.create({ qr: qr._id, visitorId, visits: 1, firstVisit: now, lastVisit: now });
      await logEvent({ qr: qr._id, customer: c._id, type: "scan", device: deviceOf(req), firstVisit: true });
      return json({ success: true, isNew: true, customer: view(c) });
    }
    if ((now - new Date(c.lastVisit || 0)) / 3600000 >= VISIT_GAP_HOURS) c.visits += 1;
    c.lastVisit = now;
    await c.save();
    await logEvent({ qr: qr._id, customer: c._id, type: "scan", device: deviceOf(req) });
    return json({ success: true, isNew: false, customer: view(c) });
  } catch (err) {
    console.error("SMARTQR VISIT:", err);
    return fail("Server error", 500);
  }
}
