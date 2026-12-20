/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * GET /api/admin/reseller-reports                 -> all resellers with totals
 * GET /api/admin/reseller-reports?resellerId=...  -> timeline + accounts for one reseller
 *     (&category=&status=&userId=&q=&from=&to=&page=&limit=)
 * Only for the AllChat admin account (or a request with the admin key).
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { listResellers, resellerReport } from "@/lib/reseller-reports";

const ADMIN_SECRET = process.env.ADMIN_SECRET_KEY || "admin123";

async function allowed(req: Request) {
  if (req.headers.get("x-admin-key") === ADMIN_SECRET) return true;
  const session: any = await getServerSession(authOptions);
  const u = session?.user;
  // The account that really logged in must be the AllChat admin (not a switched-into dashboard)
  return !!u && isPlatformAdmin(u.originalName || u.name) && (!u.originalId || String(u.originalId) === String(u.id));
}

export async function GET(req: Request) {
  try {
    if (!(await allowed(req))) return NextResponse.json({ success: false, message: "Only the AllChat admin can open this." }, { status: 403 });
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
