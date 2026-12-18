import SmartQRCustomer from "@/models/SmartQRCustomer";
import SmartQREvent from "@/models/SmartQREvent";
import { loadQR, json, fail, validVisitor, logEvent, deviceOf, applyDetails, cardFinished } from "@/lib/smartqr";

const MIN_SECONDS = 8; // they must have opened the link at least this long ago

const view = (c) => ({ name: c.name || "", visits: c.visits, stamps: c.stamps, lastStampAt: c.lastStampAt, rewardsRedeemed: c.rewardsRedeemed, tasksDone: (c.tasksDone || []).map((t) => ({ taskId: t.taskId, status: t.status })), hasDetails: !!(c.detailsAt || c.name), noNewCard: !!c.noNewCard, prize: c.prize?.giftId ? { giftId: c.prize.giftId, name: c.prize.name } : null });

// Public. Claim a bonus stamp for a task like "Follow us on Instagram": { visitorId, taskId, name?, phone? }
// Instagram/YouTube/Google don't tell websites who followed, so we check the person really opened
// the link first, allow each task once per person, and (optionally) let staff approve it.
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const qr = await loadQR(slug);
    if (!qr || qr.active === false || !qr.stamp?.enabled) return fail("Stamp card is not active", 404);
    const body = await req.json().catch(() => ({}));
    if (!validVisitor(body.visitorId)) return fail("Bad visitor id");
    const task = (qr.stamp.tasks || []).find((t) => t.id === body.taskId && t.enabled);
    if (!task) return fail("This bonus is not available");
    const c = await SmartQRCustomer.findOne({ qr: qr._id, visitorId: body.visitorId });
    if (!c) return fail("Please reload the page and try again");

    if (cardFinished(qr.stamp, c)) return fail("You've completed your stamp card. Thank you for being a regular! 💚");
    const missing = applyDetails(qr.stamp, c, body);
    if (missing) return json({ success: false, error: missing, need: "details" }, 400);

    const done = (c.tasksDone || []).find((t) => t.taskId === task.id);
    if (done?.status === "approved") { await c.save(); return fail("You already got this bonus stamp. Thank you! 💚"); }
    if (done?.status === "pending") { await c.save(); return fail("Already sent. The staff will confirm it."); }
    if (done?.status === "rejected") { await c.save(); return fail("The staff couldn't confirm this one."); }

    // They must have opened the link from this page first.
    const opened = await SmartQREvent.findOne({ qr: qr._id, customer: c._id, type: "click", linkId: task.linkId }).sort({ at: -1 }).lean();
    if (!opened) { await c.save(); return json({ success: false, error: "Tap the button first, then come back here.", need: "open" }, 400); }
    if (Date.now() - new Date(opened.at) < MIN_SECONDS * 1000) { await c.save(); return json({ success: false, error: "Finish it in the app, then come back and tap again.", need: "wait" }, 400); }

    if (qr.stamp.taskVerify === "staff") {
      c.tasksDone.push({ taskId: task.id, status: "pending", at: new Date() });
      await c.save();
      return json({ success: true, pending: true, customer: view(c) });
    }

    if (c.stamps >= qr.stamp.total) { await c.save(); return fail("Your card is already full. Show it at the counter to get your reward!"); }
    c.tasksDone.push({ taskId: task.id, status: "approved", at: new Date() });
    c.stamps += 1;
    c.totalStamps += 1;
    await c.save();
    await logEvent({ qr: qr._id, customer: c._id, type: "stamp", linkId: task.linkId, device: deviceOf(req), check: "task" });
    return json({ success: true, customer: view(c), full: c.stamps >= qr.stamp.total });
  } catch (err) {
    console.error("SMARTQR TASK:", err);
    return fail("Server error", 500);
  }
}
