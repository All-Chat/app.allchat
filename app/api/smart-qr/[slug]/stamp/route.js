import SmartQRCustomer from "@/models/SmartQRCustomer";
import SmartQRCode from "@/models/SmartQRCode";
import { loadQR, json, fail, validVisitor, applyDetails, cardFinished, logEvent, deviceOf, distanceMeters, counterCodeOk } from "@/lib/smartqr";

const view = (c) => ({ name: c.name || "", visits: c.visits, stamps: c.stamps, lastStampAt: c.lastStampAt, rewardsRedeemed: c.rewardsRedeemed, tasksDone: (c.tasksDone || []).map((t) => ({ taskId: t.taskId, status: t.status })), hasDetails: !!(c.detailsAt || c.name), noNewCard: !!c.noNewCard, prize: c.prize?.giftId ? { giftId: c.prize.giftId, name: c.prize.name } : null });
const need = (error, what) => json({ success: false, error, need: what }, 403);
const far = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

// Public. Collect a stamp: { visitorId, name, phone, code?, location? }
// Rewards are given by the shop from the dashboard ("Give reward").
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const qr = await loadQR(slug);
    if (!qr || qr.active === false || !qr.stamp?.enabled) return fail("Stamp card is not active", 404);
    const body = await req.json().catch(() => ({}));
    if (!validVisitor(body.visitorId)) return fail("Bad visitor id");
    const c = await SmartQRCustomer.findOne({ qr: qr._id, visitorId: body.visitorId });
    if (!c) return fail("Please reload the page and try again");

    // 1. Customer details (first time) — saved even if a later check fails
    const missing = applyDetails(qr.stamp, c, body);
    if (missing) return json({ success: false, error: missing, need: "details" }, 400);
    await c.save();

    // 2. Card finished / full / wait time
    if (cardFinished(qr.stamp, c)) return fail("You've completed your stamp card. Thank you for being a regular! 💚");
    if (c.stamps >= qr.stamp.total) return fail("Your card is full. Show it at the counter to get your reward!");
    const hoursSince = c.lastStampAt ? (Date.now() - new Date(c.lastStampAt)) / 3600000 : Infinity;
    if (hoursSince < qr.stamp.cooldownHours) {
      const left = Math.ceil(qr.stamp.cooldownHours - hoursSince);
      return fail(`Already stamped. Next stamp in ${left} hour${left === 1 ? "" : "s"}.`, 429);
    }

    // 3. In-shop checks: stop people collecting stamps from home.
    const checks = [];
    let distance;
    if (qr.stamp.geo?.enabled && Number.isFinite(qr.stamp.geo.lat)) {
      const loc = body.location || {};
      const lat = Number(loc.lat), lng = Number(loc.lng), acc = Math.max(0, Number(loc.accuracy) || 0);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return need("Please allow location so we can check you are at the shop.", "location");
      distance = distanceMeters({ lat, lng }, { lat: qr.stamp.geo.lat, lng: qr.stamp.geo.lng });
      // Phone GPS is rough indoors, so allow its stated accuracy on top (up to 150 m).
      if (distance > qr.stamp.geo.radius + Math.min(acc, 150)) {
        return need(`You seem to be ${far(distance)} away from the shop. Stamps can only be collected at the shop.`, "location");
      }
      checks.push("location");
    }
    if (qr.stamp.counter?.enabled) {
      const digits = qr.stamp.counter.digits || 4;
      const code = String(body.code || "").replace(/\D/g, "");
      if (!code) return need(`Enter the ${digits}-digit code from the staff.`, "code");
      if (qr.stamp.counter.mode === "onetime") {
        // Each code works once. Mark it used in the same step so two phones can't share it.
        const hit = await SmartQRCode.findOneAndUpdate(
          { qr: qr._id, code, usedAt: null, cancelledAt: null, expiresAt: { $gt: new Date() } },
          { $set: { usedAt: new Date(), usedBy: c._id } },
          { returnDocument: "after" }
        );
        if (!hit) return need("That code is wrong, already used or expired. Ask the staff for a new code.", "code");
        checks.push("otp");
      } else {
        if (!counterCodeOk(qr.stamp.counterSecret, code, digits)) return need("That code is wrong or has expired. Use the code on the counter screen now.", "code");
        checks.push("code");
      }
    }

    // 4. Stamp!
    c.stamps += 1;
    c.totalStamps += 1;
    c.lastStampAt = new Date();
    await c.save();
    await logEvent({ qr: qr._id, customer: c._id, type: "stamp", device: deviceOf(req), check: checks.join("+") || "none", distance });
    return json({ success: true, customer: view(c), full: c.stamps >= qr.stamp.total });
  } catch (err) {
    console.error("SMARTQR STAMP:", err);
    return fail("Server error", 500);
  }
}
