import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import WebWidget from "@/models/WebWidget";
import { decrementUsage } from "@/lib/limits";
import { sanitizeWidget, validPhone } from "@/lib/webWidget";
import { widgetUser, fail, ownerView } from "@/lib/webWidgetServer";

type Ctx = { params: Promise<{ id: string }> };

async function loadOwned(id: string) {
  const user = await widgetUser();
  if (!user) return { error: fail("Please log in", 401) };
  if (!mongoose.isValidObjectId(id)) return { error: fail("Widget not found", 404) };
  await connectDB();
  const widget = await WebWidget.findOne({ _id: id, userId: user.id });
  if (!widget) return { error: fail("Widget not found", 404) };
  return { widget, user };
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const { widget, error } = await loadOwned(id);
  if (error) return error;
  return NextResponse.json({ success: true, item: ownerView(widget) });
}

// Save settings.
export async function PUT(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { widget, error } = await loadOwned(id);
    if (error) return error;
    const data = sanitizeWidget(await req.json().catch(() => ({})));
    if ("phone" in data && data.phone && !validPhone(data.phone)) {
      return fail("Please enter a full WhatsApp number with country code, e.g. 919876543210");
    }
    widget.set(data);
    await widget.save();
    return NextResponse.json({ success: true, item: ownerView(widget) });
  } catch (err) {
    console.error("WEB WIDGET SAVE:", err);
    return fail("Could not save the widget", 500);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { widget, user, error } = await loadOwned(id);
    if (error) return error;
    await widget.deleteOne();
    await decrementUsage(user.id, "webWidgets");
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("WEB WIDGET DELETE:", err);
    return fail("Could not delete the widget", 500);
  }
}
