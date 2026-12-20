/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * GET /api/admin/reseller-reports                 -> all resellers with totals
 * GET /api/admin/reseller-reports?resellerId=...  -> timeline + accounts for one reseller
 *     (&category=&status=&userId=&q=&from=&to=&page=&limit=)
 * Only for the AllChat admin account.
 */
import { NextResponse } from "next/server";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { listResellers, resellerReport } from "@/lib/reseller-reports";



export async function GET(req: Request) {
  try {
    // AllChat admin with 2FA on and a recent login
    const access = await adminAccess();
    if (access !== "ok") return NextResponse.json(adminDenied(access), { status: 403 });
    const sp = new URL(req.url).searchParams;
    const resellerId = sp.get("resellerId");
    if (!resellerId) return NextResponse.json({ success: true, resellers: await listResellers() });
    const report = await resellerReport(resellerId, {
      category: sp.get("category") || undefined,
      status: sp.get("status") || undefined,
      userId: sp.get("userId") || undefined,
      q: sp.get("q") || undefined,
      from: sp.get("from") || undefined,
      to: sp.get("to") || undefined,
      page: Number(sp.get("page")) || 1,
      limit: Number(sp.get("limit")) || 50,
    });
    if (!report) return NextResponse.json({ success: false, message: "Reseller not found" }, { status: 404 });
    return NextResponse.json({ success: true, ...report });
  } catch (e: any) {
    console.error("[reseller-reports]", e);
    return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 });
  }
}
