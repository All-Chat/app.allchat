import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/platform-admin-server";
import { saveBrandAsset } from "@/lib/brand-assets";


/** POST /api/admin/whitelabel/upload (multipart "file") -> { url } for a logo or favicon */
export async function POST(req: Request) {
  if (!(await isAdminRequest())) {
    return NextResponse.json({ success: false, message: "Admin access required" }, { status: 403 });
  }
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ success: false, message: "No file uploaded" }, { status: 400 });
    const { url, error } = await saveBrandAsset(Buffer.from(await file.arrayBuffer()));
    if (error || !url) return NextResponse.json({ success: false, message: error }, { status: 400 });
    return NextResponse.json({ success: true, url });
  } catch (e) {
    console.error("[whitelabel] upload failed:", e);
    return NextResponse.json({ success: false, message: "Upload failed" }, { status: 500 });
  }
}
