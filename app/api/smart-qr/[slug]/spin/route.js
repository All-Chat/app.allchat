import SmartQRCustomer from "@/models/SmartQRCustomer";
import { loadQR, json, fail, validVisitor, logEvent, deviceOf, drawGift } from "@/lib/smartqr";

// Public. Customer with a full card spins the gift wheel: { visitorId }
// The gift is picked HERE on the server (not on the phone), so nobody can choose their own prize.
// One spin per full card: spinning again returns the same gift until the shop gives it.
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const qr = await loadQR(slug);
    if (!qr || qr.active === false || !qr.stamp?.enabled) return fail("Stamp card is not active", 404);
    const gifts = qr.stamp.gifts || [];
    if (!gifts.length) return fail("This shop has no gift wheel");
    const { visitorId } = await req.json().catch(() => ({}));
    if (!validVisitor(visitorId)) return fail("Bad visitor id");
    const c = await SmartQRCustomer.findOne({ qr: qr._id, visitorId });
    if (!c) return fail("Please reload the page and try again");
    if (c.stamps < qr.stamp.total) return fail("Fill your stamp card first!");

    if (c.prize?.giftId) {
      const g = gifts.find((x) => x.id === c.prize.giftId);
      return json({ success: true, again: true, gift: { id: c.prize.giftId, name: c.prize.name, image: g?.image || "" } });
    }

    const g = drawGift(gifts);
    if (!g) return fail("No gift can be won right now. Show this screen at the counter.");
    c.prize = { giftId: g.id, name: g.name, at: new Date() };
    await c.save();
    await logEvent({ qr: qr._id, customer: c._id, type: "spin", prize: g.name, device: deviceOf(req) });
    return json({ success: true, gift: { id: g.id, name: g.name, image: g.image || "" } });
  } catch (err) {
    console.error("SMARTQR SPIN:", err);
    return fail("Server error", 500);
  }
}
