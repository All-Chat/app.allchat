import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import WebWidget from "@/models/WebWidget";
import { limitGuard, incrementUsage } from "@/lib/limits";
import { WIDGET_DEFAULTS, sanitizeWidget } from "@/lib/webWidget";
import { widgetUser, fail, newPublicId, ownerView } from "@/lib/webWidgetServer";

// List my website chat widgets.
export async function GET() {
  try {
    const user = await widgetUser();
    if (!user) return fail("Please log in", 401);
    await connectDB();
    const list = await WebWidget.find({ userId: user.id }).sort({ createdAt: 1 });
    return NextResponse.json({ success: true, items: list.map(ownerView) });
  } catch (err) {
    console.error("WEB WIDGET LIST:", err);
    return fail("Server error", 500);
  }
}

// Create a widget (starts with sensible defaults plus whatever the page sends).
export async function POST(req: Request) {
  try {
    const user = await widgetUser();
    if (!user) return fail("Please log in", 401);
    const blocked = await limitGuard(user.id, "webWidgets");
    if (blocked) return blocked;
    const data = sanitizeWidget(await req.json().catch(() => ({})));
    await connectDB();
    let publicId = newPublicId();
    for (let i = 0; i < 5 && (await WebWidget.exists({ publicId })); i++) publicId = newPublicId();
    const widget = await WebWidget.create({
      ...WIDGET_DEFAULTS,
      ...data,
      publicId,
      userId: user.id,
      tenantId: user.tenantId,
      createdBy: user.id,
    });
    await incrementUsage(user.id, "webWidgets");
    return NextResponse.json({ success: true, item: ownerView(widget) }, { status: 201 });
  } catch (err) {
    console.error("WEB WIDGET CREATE:", err);
    return fail("Could not create the widget", 500);
  }
}
