import PushDevice from "@/models/PushDevice";
import { fail, getChatScope } from "@/lib/chat-scope";
import { deviceOf } from "@/lib/device-name";
import { decrementUsage, incrementUsage, limitGuard } from "@/lib/limits";
import { pushAddressOk, pushKeys, pushTo } from "@/lib/push";

/** The key for the browser, and the devices of this person. */
export async function GET() {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const devices = await PushDevice.find({ personId: scope.personId }).sort({ createdAt: -1 }).select("name createdAt endpoint").lean();
  return Response.json({ success: true, publicKey: (await pushKeys()).publicKey, devices });
}

/** { subscription } adds this device; { test: true } sends a test alert to all devices of this person. */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  if (b.test === true) {
    const n = await pushTo([scope.personId], { title: "AllChat", body: "Alerts work on this device.", url: "/chat", tag: "test" });
    return n ? Response.json({ success: true, sent: n }) : fail("No device could be reached. Switch the alerts off and on again.");
  }
  const { device, browser } = deviceOf({ userAgent: req.headers.get("user-agent") || "" });
  const s = b.subscription || {}, p256dh = String(s.keys?.p256dh || ""), auth = String(s.keys?.auth || "");
  if (!pushAddressOk(String(s.endpoint || "")) || Buffer.from(p256dh, "base64url").length !== 65 || Buffer.from(auth, "base64url").length !== 16) return fail("This browser can't get alerts.");
  if (!(await PushDevice.exists({ endpoint: s.endpoint }))) {
    const blocked = await limitGuard(scope.userId, "phoneDevices");
    if (blocked) return blocked;
    await incrementUsage(scope.userId, "phoneDevices");
  }
  await PushDevice.updateOne({ endpoint: s.endpoint }, { $set: { personId: scope.personId, key: scope.tenantId, p256dh, auth, name: device && browser ? `${device}, ${browser}` : "This device" } }, { upsert: true });
  return Response.json({ success: true });
}

/** ?id=<device> or ?endpoint=<this browser> */
export async function DELETE(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, id = q.get("id") || "";
  const gone = await PushDevice.deleteOne({ personId: scope.personId, ...(/^[a-f\d]{24}$/i.test(id) ? { _id: id } : { endpoint: q.get("endpoint") || "-" }) });
  if (gone.deletedCount) await decrementUsage(scope.userId, "phoneDevices");
  return Response.json({ success: true });
}
