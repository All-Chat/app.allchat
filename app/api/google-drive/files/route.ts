/* eslint-disable @typescript-eslint/no-explicit-any */
// List / search the user's Google Drive files for the Drive picker.
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { listDriveFiles, type DriveKind } from "@/lib/google-workspace";
import { friendlyError } from "@/lib/meetings";

const KINDS: DriveKind[] = ["all", "image", "video", "document", "audio"];

export async function GET(req: NextRequest) {
  const s = await getServerSession(authOptions);
  const userId = s?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const p = req.nextUrl.searchParams;
  const kind = (KINDS.includes(p.get("kind") as DriveKind) ? p.get("kind") : "all") as DriveKind;
  try {
    const data = await listDriveFiles(String(userId), {
      q: p.get("q") || "",
      kind,
      folderId: p.get("folderId") || "",
      pageToken: p.get("pageToken") || "",
    });
    return NextResponse.json({ success: true, ...data });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: friendlyError(e), needsSetup: e?.status === 412 }, { status: e?.status === 412 ? 412 : 400 });
  }
}
