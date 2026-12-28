/* eslint-disable @typescript-eslint/no-explicit-any */
/** Admin Panel → REST API → Report (AllChat admin only). ?days=7 (0 = lifetime)&key=&result=ok|failed&q=address&page=1 */
import { connectDB } from "@/lib/mongodb";
import { adminAccess, adminDenied } from "@/lib/platform-admin-server";
import { chartSpots } from "@/lib/chart-spots";
import ApiCall from "@/models/ApiCall";
import ApiKey from "@/models/ApiKey";
import Message from "@/models/Message";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PER_PAGE = 50, DAY = 86400_000, INDIA = 5.5 * 3600_000;

export async function GET(req: Request) {
  const access = await adminAccess();
  if (access !== "ok") return Response.json(adminDenied(access), { status: 403 });
  await connectDB();
  const p = new URL(req.url).searchParams;
  const life = p.get("days") === "0";
  const page = Math.max(1, Math.floor(Number(p.get("page"))) || 1);
  const match: any = /^[a-f\d]{24}$/i.test(p.get("key") || "") ? { keyId: p.get("key") } : {};
  // From midnight in India, today included
  const today = Math.floor((Date.now() + INDIA) / DAY);
  let days = [1, 7, 30, 90].includes(Number(p.get("days"))) ? Number(p.get("days")) : 7;
  if (life) {
    const first: any = await ApiCall.findOne(match).sort({ at: 1 }).select("at").lean();
    days = first ? today - Math.floor((+first.at + INDIA) / DAY) + 1 : 1;
  } else match.at = { $gte: new Date((today - days + 1) * DAY - INDIA) };
  const spots = chartSpots(today, days), byMonth = spots[0].length === 7;
  const list: any = { ...match };
  if (p.get("result") === "ok") list.ok = true;
  if (p.get("result") === "failed") list.ok = false;
  const q = (p.get("q") || "").trim().slice(0, 100);
  if (q) { const word = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); list.$or = [{ path: word }, { error: word }]; }

  const [perDay, rows, total] = await Promise.all([
    ApiCall.aggregate([{ $match: match }, { $group: { _id: { day: { $dateToString: { date: "$at", format: byMonth ? "%Y-%m" : "%Y-%m-%d", timezone: "+05:30" } }, ok: "$ok" }, n: { $sum: 1 } } }]),
    ApiCall.find(list).sort({ at: -1 }).skip((page - 1) * PER_PAGE).limit(PER_PAGE).lean(),
    ApiCall.countDocuments(list),
  ]);
  const wamids = rows.map((r) => r.messageId).filter(Boolean);
  const [keys, users, messages] = await Promise.all([
    ApiKey.find({ _id: { $in: rows.map((r) => r.keyId) } }).select("name prefix").lean<any[]>(),
    User.find({ _id: { $in: rows.flatMap((r) => [r.userId, r.customerId]).filter(Boolean) } }).select("name email").lean<any[]>(),
    wamids.length ? Message.find({ whatsappMessageId: { $in: wamids } }).select("whatsappMessageId status error").lean<any[]>() : [],
  ]);
  const n = (day: string, ok: boolean) => perDay.find((d: any) => d._id.day === day && d._id.ok === ok)?.n || 0;
  const daily = spots.map((day) => ({ day, ok: n(day, true), failed: n(day, false) }));
  const sum = (k: "ok" | "failed") => daily.reduce((s, d) => s + d[k], 0);
  return Response.json({
    success: true, daily, ok: sum("ok"), failed: sum("failed"), total, page, pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    calls: rows.map((r) => {
      const k = keys.find((x) => String(x._id) === r.keyId), u = users.find((x) => String(x._id) === r.userId), m = messages.find((x) => x.whatsappMessageId === r.messageId);
      return { id: String(r._id), at: r.at, method: r.method, path: r.path, ok: r.ok, status: r.status, error: r.error, ip: r.ip, ms: r.ms, key: k?.name || "Deleted key", prefix: k?.prefix || "", user: u?.name || u?.email || "Deleted user", customer: r.customerId ? users.find((x) => String(x._id) === r.customerId)?.name || "Deleted user" : "", message: m ? { status: m.status, error: m.error || "" } : null };
    }),
  });
}
