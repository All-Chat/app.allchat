/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The optional password of a reseller's or main account's own panel (lib/panel-password.ts).
 * GET                             { needed }: does this account have one?
 * POST { password }               open the panel in this browser
 * PUT  { current, password }      change it (it can't be removed here; only the AllChat admin can)
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { logActivity } from "@/lib/activity";
import { checkPanelPassword, panelHash, PANEL_MS, setPanelPassword, unlockPanel } from "@/lib/panel-password";
import { passwordProblem } from "@/lib/passwords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const bad = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

/** The logged-in account with its panel password; someone above who opened this dashboard is not asked. */
async function me() {
  const session: any = await getServerSession(authOptions);
  const id = String(session?.user?.id || "");
  if (!id) return null;
  if (session.user.originalId && String(session.user.originalId) !== id) return { id, hash: "" };
  await connectDB();
  return { id, hash: await panelHash(id) };
}

export async function GET() {
  const u = await me();
  return NextResponse.json({ success: true, needed: !!u?.hash });
}

async function check(u: { id: string; hash: string }, typed: string) {
  const r = await checkPanelPassword(u.id, u.hash, typed);
  if (r === "wait") return bad("Too many wrong tries. Wait 15 minutes and try again.", 429);
  return r === "wrong" ? bad("Wrong password.", 401) : null;
}

export async function POST(req: Request) {
  const u = await me();
  if (!u) return bad("Please log in again.", 401);
  if (!u.hash) return NextResponse.json({ success: true, left: 0 });
  const b: any = await req.json().catch(() => ({}));
  const no = await check(u, String(b?.password || ""));
  if (no) return no;
  await unlockPanel(u.id, u.hash);
  return NextResponse.json({ success: true, left: PANEL_MS });
}

export async function PUT(req: Request) {
  const u = await me();
  if (!u) return bad("Please log in again.", 401);
  if (!u.hash) return bad("This panel has no password. Only the AllChat admin can add one.", 403);
  const b: any = await req.json().catch(() => ({}));
  const password = String(b?.password || "");
  const weak = passwordProblem(password);
  if (weak) return bad(weak, 400);
  const no = await check(u, String(b?.current || ""));
  if (no) return no;
  await unlockPanel(u.id, await setPanelPassword(u.id, password));
  logActivity({ userId: u.id, type: "security", status: "success", message: "Panel password changed by the user" });
  return NextResponse.json({ success: true });
}
