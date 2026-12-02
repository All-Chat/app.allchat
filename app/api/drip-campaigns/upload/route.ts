/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Media from "@/models/Media";
import { resolveSender } from "@/lib/drip";

const MAX_BYTES: Record<string, number> = { image: 5 * 1024 * 1024, video: 16 * 1024 * 1024, document: 100 * 1024 * 1024 };

// Upload a template header file to WhatsApp using the campaign's sender number.
// Returns a WhatsApp media ID (WhatsApp keeps uploaded media for about 30 days).
export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const form = await req.formData();
    const file = form.get("file") as File | null;
    const senderPhoneId = String(form.get("senderPhoneId") || "");
    const kind = String(form.get("mediaType") || "").toLowerCase();
    if (!file) return NextResponse.json({ success: false, message: "No file uploaded" }, { status: 400 });
    if (!["image", "video", "document"].includes(kind)) return NextResponse.json({ success: false, message: "Unsupported media type" }, { status: 400 });
    if (file.size > MAX_BYTES[kind]) {
      return NextResponse.json({ success: false, message: `File too large (max ${MAX_BYTES[kind] / 1024 / 1024}MB for ${kind})` }, { status: 400 });
    }

    const sender = await resolveSender(userId, senderPhoneId);
    if (!sender) return NextResponse.json({ success: false, message: "Choose a connected WhatsApp number first" }, { status: 400 });

    const meta = new FormData();
    meta.append("messaging_product", "whatsapp");
    meta.append("file", file);
    const res = await fetch(`https://graph.facebook.com/v21.0/${sender.phoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sender.token}` },
      body: meta,
    });
    const data: any = await res.json();
    if (!res.ok || !data.id) {
      return NextResponse.json({ success: false, message: data.error?.message || "WhatsApp upload failed" }, { status: 500 });
    }

    await Media.create({ userId, mediaId: data.id, type: kind, filename: file.name }).catch(() => {});
    return NextResponse.json({ success: true, mediaId: data.id, filename: file.name });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
