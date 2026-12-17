import { loadOwned, json, fail, counterCode, COUNTER_PERIOD, newCounterSecret } from "@/lib/smartqr";

// Owner/staff only: the code to show on the counter screen right now.
export async function GET(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    if (!qr.stamp?.enabled || !qr.stamp?.counter?.enabled) return json({ success: true, enabled: false, name: qr.name });
    if (!qr.stamp.counterSecret) {
      qr.set("stamp.counterSecret", newCounterSecret());
      await qr.save();
    }
    const now = Date.now();
    const left = COUNTER_PERIOD - (Math.floor(now / 1000) % COUNTER_PERIOD);
    const mode = qr.stamp.counter.mode || "rotating";
    const digits = qr.stamp.counter.digits || 4;
    if (mode === "onetime") return json({ success: true, enabled: true, mode, digits, name: qr.name });
    return json({ success: true, enabled: true, mode, digits, name: qr.name, code: counterCode(qr.stamp.counterSecret, now, digits), secondsLeft: left, period: COUNTER_PERIOD });
  } catch (err) {
    console.error("SMARTQR COUNTER:", err);
    return fail("Server error", 500);
  }
}
