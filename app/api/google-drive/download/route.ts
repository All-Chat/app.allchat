/* eslint-disable @typescript-eslint/no-explicit-any */
// Download one Google Drive file for the picker. The browser turns it into a normal File
// and passes it to the existing upload flows (template sample, message media, workflow media).
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { downloadDriveFile } from "@/lib/google-workspace";
import { friendlyError } from "@/lib/meetings";

export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const s = await getServerSession(authOptions);
  const userId = s?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ success: false, error: "Missing file id" }, { status: 400 });
  try {
    const file = await downloadDriveFile(String(userId), id);
    return new NextResponse(new Uint8Array(file.buffer), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.buffer.length),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "X-File-Name": encodeURIComponent(file.name),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: friendlyError(e) }, { status: e?.status && e.status < 500 ? e.status : 400 });
  }
}
