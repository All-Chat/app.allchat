import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { timingSafeEqual } from "crypto";

import { connectDB } from "@/lib/mongodb";
import CommerceMedia from "@/models/CommerceMedia";
import { commerceMediaSignature } from "@/lib/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public, signed media link for carousel card headers (Meta downloads it at send time).
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ success: false, message: "Invalid media ID." }, { status: 400 });
  }

  const provided = request.nextUrl.searchParams.get("sig") || "";
  const expected = commerceMediaSignature(id);
  if (
    !expected ||
    !/^[a-f0-9]{64}$/i.test(provided) ||
    !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(provided, "hex"))
  ) {
    return NextResponse.json({ success: false, message: "Invalid media link." }, { status: 403 });
  }

  await connectDB();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const media: any = await CommerceMedia.findById(id).select("+data").lean();
  if (!media?.data) {
    return NextResponse.json({ success: false, message: "Media not found." }, { status: 404 });
  }

  const buffer = Buffer.from(media.data.buffer ?? media.data);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": media.mimeType,
      "Content-Length": String(buffer.length),
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
