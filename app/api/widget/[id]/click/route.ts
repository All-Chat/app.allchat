import { connectDB } from "@/lib/mongodb";
import WebWidget from "@/models/WebWidget";
import { today } from "@/lib/webWidgetServer";

type Ctx = { params: Promise<{ id: string }> };

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Public: POST /api/widget/<publicId>/click?d=m|d
 * Sent by the website button (navigator.sendBeacon) each time a visitor opens the chat.
 */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!/^[a-z0-9]{6,20}$/.test(id)) return new Response(null, { status: 404, headers: CORS });
  try {
    const device = new URL(req.url).searchParams.get("d") === "m" ? "mobile" : "desktop";
    await connectDB();
    await WebWidget.updateOne(
      { publicId: id, enabled: true },
      {
        $inc: { "stats.clicks": 1, [`stats.${device}`]: 1, [`stats.daily.${today()}`]: 1 },
        $set: { "stats.lastClickAt": new Date() },
      }
    );
    return new Response(null, { status: 204, headers: CORS });
  } catch (err) {
    console.error("WEB WIDGET CLICK:", err);
    return new Response(null, { status: 500, headers: CORS });
  }
}
