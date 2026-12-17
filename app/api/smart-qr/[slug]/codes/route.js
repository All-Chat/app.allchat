import SmartQRCode from "@/models/SmartQRCode";
import SmartQRCustomer from "@/models/SmartQRCustomer";
import { loadOwned, json, fail, randomCode } from "@/lib/smartqr";

const CODE_MINUTES = 10; // a one-time code must be used within 10 minutes

const view = (c, names) => ({
  code: c.code,
  createdAt: c.createdAt,
  expiresAt: c.expiresAt,
  usedAt: c.usedAt,
  usedBy: c.usedBy ? names[String(c.usedBy)] || "Customer" : null,
  cancelledAt: c.cancelledAt || null,
});

// Staff: recent one-time codes and whether they were used.
export async function GET(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const list = await SmartQRCode.find({ qr: qr._id }).sort({ createdAt: -1 }).limit(12).lean();
    const people = await SmartQRCustomer.find({ _id: { $in: list.map((c) => c.usedBy).filter(Boolean) } }, { name: 1 }).lean();
    const names = Object.fromEntries(people.map((p) => [String(p._id), p.name || "Guest"]));
    return json({ success: true, codes: list.map((c) => view(c, names)) });
  } catch (err) {
    console.error("SMARTQR CODES:", err);
    return fail("Server error", 500);
  }
}

// Staff press "Get code": make a new unique code with the chosen number of digits.
export async function POST(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, user, error } = await loadOwned(slug);
    if (error) return error;
    if (!qr.stamp?.enabled || !qr.stamp?.counter?.enabled || qr.stamp.counter.mode !== "onetime") return fail("One-time codes are off for this Smart QR");
    const digits = qr.stamp.counter.digits || 4;
    const now = new Date();
    let code;
    for (let i = 0; i < 25; i++) {
      const c = randomCode(digits);
      // Unique among codes that could still be used
      if (!(await SmartQRCode.exists({ qr: qr._id, code: c, usedAt: null, expiresAt: { $gt: now } }))) { code = c; break; }
    }
    if (!code) return fail("Too many open codes. Wait a few minutes or use more digits.", 409);
    const doc = await SmartQRCode.create({ qr: qr._id, code, createdBy: user.id, expiresAt: new Date(now.getTime() + CODE_MINUTES * 60000) });
    return json({ success: true, code: doc.code, expiresAt: doc.expiresAt, minutes: CODE_MINUTES }, 201);
  } catch (err) {
    console.error("SMARTQR NEW CODE:", err);
    return fail("Server error", 500);
  }
}

// Staff cancel a code that is still waiting: { code }
export async function DELETE(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const { code } = await req.json().catch(() => ({}));
    if (typeof code !== "string" || !/^\d{4,8}$/.test(code)) return fail("Bad code");
    const now = new Date();
    const hit = await SmartQRCode.findOneAndUpdate(
      { qr: qr._id, code, usedAt: null, cancelledAt: null, expiresAt: { $gt: now } },
      { $set: { cancelledAt: now, expiresAt: now } },
      { returnDocument: "after" }
    );
    if (!hit) return fail("That code was already used, cancelled or expired", 404);
    return json({ success: true });
  } catch (err) {
    console.error("SMARTQR CANCEL CODE:", err);
    return fail("Server error", 500);
  }
}
