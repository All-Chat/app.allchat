import { NextRequest, NextResponse } from "next/server";
import { getAppointmentAuth } from "@/lib/appointments-auth";
import { MEDIA_RULES, extOf, isOwnedMedia, mimeOf, readMedia, saveMedia } from "@/lib/appointment-media";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const unauthorized = () => NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

// POST multipart: file, kind (IMAGE | VIDEO | DOCUMENT)
export async function POST(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();

  const form = await req.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  const kind = String(form?.get("kind") || "").toUpperCase();
  const rule = MEDIA_RULES[kind];
  if (!file || typeof file === "string") return NextResponse.json({ success: false, message: "No file uploaded" }, { status: 400 });
  if (!rule) return NextResponse.json({ success: false, message: "Unknown media type" }, { status: 400 });

  const ext = extOf(file.name);
  if (!rule.exts.includes(ext))
    return NextResponse.json(
      { success: false, message: `WhatsApp accepts ${rule.exts.map((e) => "." + e).join(", ")} for a ${kind.toLowerCase()} header` },
      { status: 400 }
    );
  if (file.size > rule.maxMb * 1024 * 1024)
    return NextResponse.json({ success: false, message: `File is too large: WhatsApp allows up to ${rule.maxMb} MB` }, { status: 400 });

  const name = await saveMedia(String(auth.userId), file.name, Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ success: true, file: name, filename: file.name, size: file.size });
}

// GET ?file=... (preview in the settings page; only the owner can read it)
export async function GET(req: NextRequest) {
  const auth = await getAppointmentAuth();
  if (!auth) return unauthorized();
  const name = req.nextUrl.searchParams.get("file") || "";
  if (!isOwnedMedia(name, String(auth.userId))) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
  try {
    const bytes = await readMedia(name);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": mimeOf(name), "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
  }
}
