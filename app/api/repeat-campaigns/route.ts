/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fail } from "@/lib/chat-scope";
import { decrementUsage, incrementUsage, limitGuard } from "@/lib/limits";
import { connectDB } from "@/lib/mongodb";
import { dayOf } from "@/lib/repeat-campaigns";
import { rightGuard } from "@/lib/rights";
import Campaign from "@/models/Campaign";
import RepeatCampaign from "@/models/RepeatCampaign";

const me = async () => { await connectDB(); return (await getServerSession(authOptions))?.user?.id || null; };
const ID = /^[a-f\d]{24}$/i;

export async function GET() {
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const [list, campaigns]: any[] = await Promise.all([
    RepeatCampaign.find({ userId }).sort({ on: -1, nextAt: 1 }).lean(),
    Campaign.find({ userId, status: { $in: ["saved", "completed", "stopped"] } }).sort({ createdAt: -1 }).limit(200).select("name templateName totalMessages").lean(),
  ]);
  return Response.json({ success: true, list, campaigns });
}

/** { campaignId, every, firstAt, endAt } */
export async function POST(req: Request) {
  const no = await rightGuard("campaigns");
  if (no) return no;
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), first = new Date(b.firstAt), end = b.endAt ? new Date(`${b.endAt}T23:59:59+05:30`) : null;
  const c: any = ID.test(b.campaignId) ? await Campaign.findOne({ _id: b.campaignId, userId }).select("name").lean() : null;
  if (!c) return fail("Choose a campaign.");
  if (!["day", "week", "month"].includes(b.every)) return fail("Choose how often.");
  if (isNaN(+first) || +first < Date.now() + 60_000) return fail("Choose a first time that is still to come.");
  if (end && (isNaN(+end) || +end < +first)) return fail("The last day must be after the first time.");
  if (await RepeatCampaign.exists({ userId, campaignId: b.campaignId, on: true })) return fail("This campaign is repeated already. Change that one instead.");
  const blocked = await limitGuard(userId, "repeatCampaigns");
  if (blocked) return blocked;
  await RepeatCampaign.create({ userId, campaignId: String(c._id), name: c.name, every: b.every, day: dayOf(first), nextAt: first, endAt: end });
  await incrementUsage(userId, "repeatCampaigns");
  return Response.json({ success: true });
}

/** { id, on } or { id, nextAt } */
export async function PATCH(req: Request) {
  const no = await rightGuard("campaigns");
  if (no) return no;
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({})), r: any = ID.test(b.id) ? await RepeatCampaign.findOne({ _id: b.id, userId }).lean() : null;
  if (!r) return fail("Not found", 404);
  const set: Record<string, unknown> = {}, at = b.nextAt ? new Date(b.nextAt) : new Date(r.nextAt);
  if (b.nextAt && (isNaN(+at) || +at < Date.now() + 60_000)) return fail("Choose a time that is still to come.");
  if (b.nextAt) Object.assign(set, { nextAt: at, day: dayOf(at) });
  if (typeof b.on === "boolean") {
    if (b.on && +at < Date.now()) return fail("Its time is over. Choose a new next time first.");
    if (b.on && r.endAt && +at > +new Date(r.endAt)) set.endAt = null;
    Object.assign(set, { on: b.on, note: "" });
  }
  await RepeatCampaign.updateOne({ _id: r._id }, { $set: set });
  return Response.json({ success: true });
}

export async function DELETE(req: Request) {
  const no = await rightGuard("campaigns");
  if (no) return no;
  const userId = await me(), id = new URL(req.url).searchParams.get("id") || "";
  if (!userId) return fail("Unauthorized", 401);
  if (!ID.test(id) || !(await RepeatCampaign.deleteOne({ _id: id, userId })).deletedCount) return fail("Not found", 404);
  await decrementUsage(userId, "repeatCampaigns");
  return Response.json({ success: true });
}
