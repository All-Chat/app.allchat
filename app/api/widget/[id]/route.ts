import QRCode from "qrcode";
import { connectDB } from "@/lib/mongodb";
import WebWidget from "@/models/WebWidget";
import { buildWidgetScript, runtimeConfig, waLink, validPhone, type WidgetSettings } from "@/lib/webWidget";

type Ctx = { params: Promise<{ id: string }> };

const JS_HEADERS = {
  "Content-Type": "application/javascript; charset=utf-8",
  // Short cache so changes on the dashboard show up on the website within minutes
  "Cache-Control": "public, max-age=300, s-maxage=300",
  "Access-Control-Allow-Origin": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

const empty = (note: string) => new Response(`/* WhatsApp chat widget: ${note} */\n`, { headers: JS_HEADERS });

/**
 * Public: GET /api/widget/<publicId>.js
 * The script a business pastes on its website. It draws the WhatsApp button.
 */
export async function GET(req: Request, { params }: Ctx) {
  const { id: file } = await params;
  const publicId = file.replace(/\.js$/, "");
  if (!/^[a-z0-9]{6,20}$/.test(publicId)) return empty("unknown widget");

  try {
    await connectDB();
    const w = await WebWidget.findOne({ publicId }).lean<WidgetSettings & { _id: unknown; publicId: string; lastSeenAt?: Date | null }>();
    if (!w) return empty("unknown widget");
    if (!w.enabled) return empty("widget is switched off");
    if (!validPhone(w.phone)) return empty("no WhatsApp number set yet");

    // Remember which website loaded us (at most every 10 minutes), for the "Live on ..." badge
    const ref = req.headers.get("referer");
    const appHost = new URL(req.url).host;
    if (ref) {
      try {
        const host = new URL(ref).host;
        const stale = !w.lastSeenAt || Date.now() - new Date(w.lastSeenAt).getTime() > 10 * 60 * 1000;
        if (host && host !== appHost && stale) {
          await WebWidget.updateOne({ _id: w._id }, { $set: { lastSeenAt: new Date(), lastSeenHost: host.slice(0, 120) } });
        }
      } catch {
        /* bad referer, ignore */
      }
    }

    const qrSvg = w.desktopQr ? await QRCode.toString(waLink(w.phone, w.message), { type: "svg", margin: 0, errorCorrectionLevel: "M" }) : "";
    return new Response(buildWidgetScript(runtimeConfig(w, qrSvg)), { headers: JS_HEADERS });
  } catch (err) {
    console.error("WEB WIDGET SCRIPT:", err);
    return new Response("/* WhatsApp chat widget: temporarily unavailable */\n", { status: 500, headers: { ...JS_HEADERS, "Cache-Control": "no-store" } });
  }
}
