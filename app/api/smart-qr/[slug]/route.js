import SmartQRCustomer from "@/models/SmartQRCustomer";
import SmartQREvent from "@/models/SmartQREvent";
import SmartQRCode from "@/models/SmartQRCode";
import { loadQR, loadOwned, sanitize, publicView, ownerView, json, fail, currentUser, newCounterSecret } from "@/lib/smartqr";

// Public page data, or the full editable record for its owner.
export async function GET(req, { params }) {
  const { slug } = await params;
  try {
    const qr = await loadQR(slug);
    if (!qr) return fail("Smart QR not found", 404);
    const user = await currentUser();
    if (user && user.id === qr.userId) return json({ success: true, owner: true, data: ownerView(qr) });
    return json({ success: true, data: publicView(qr) });
  } catch (err) {
    console.error("SMARTQR GET:", err);
    return fail("Server error", 500);
  }
}

// Owner edits. The printed QR never changes, only what the page shows.
export async function PUT(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const body = await req.json().catch(() => ({}));
    const data = sanitize(body);
    if ("name" in data && !data.name) return fail("Name cannot be empty");
    if (data.stamp) {
      const counterSecret = qr.stamp?.counterSecret || (data.stamp.counter?.enabled ? newCounterSecret() : undefined);
      data.stamp = { ...data.stamp, counterSecret };
    }
    if (typeof body.active === "boolean") data.active = body.active;
    qr.set(data);
    await qr.save();
    return json({ success: true, data: ownerView(qr) });
  } catch (err) {
    console.error("SMARTQR PUT:", err);
    return fail("Could not save", 500);
  }
}

export async function DELETE(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    await SmartQRCustomer.deleteMany({ qr: qr._id });
    await SmartQREvent.deleteMany({ qr: qr._id });
    await SmartQRCode.deleteMany({ qr: qr._id });
    await qr.deleteOne();
    return json({ success: true });
  } catch (err) {
    console.error("SMARTQR DELETE:", err);
    return fail("Could not delete", 500);
  }
}
