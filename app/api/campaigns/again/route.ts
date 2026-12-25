/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { againGroup, type AgainGroup } from "@/lib/send-again";
import { fail } from "@/lib/chat-scope";
import { connectDB } from "@/lib/mongodb";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";

/** ?id=<campaign>: how many people are in each group. With &group=failed|unread|noreply: their numbers. */
export async function GET(req: Request) {
  await connectDB();
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, id = q.get("id") || "", group = q.get("group") as AgainGroup | null;
  if (!/^[a-f\d]{24}$/i.test(id) || !(await Campaign.exists({ _id: id, userId }))) return fail("Campaign not found", 404);
  const rows: any[] = await CampaignReport.collection.find({ campaignId: new mongoose.Types.ObjectId(id) }, { projection: { phone: 1, status: 1, error: 1, repliedAt: 1, "replies": { $slice: 1 } } }).toArray();
  const found = rows.map((r) => ({ phone: String(r.phone), group: againGroup(r) }));
  if (group) return Response.json({ success: true, phones: found.filter((r) => r.group === group).map((r) => r.phone) });
  const count = (g: AgainGroup) => found.filter((r) => r.group === g).length;
  return Response.json({ success: true, failed: count("failed"), unread: count("unread"), noreply: count("noreply") });
}
