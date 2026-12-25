/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { fail } from "@/lib/chat-scope";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { getScopeUserIds } from "@/lib/segments";
import DripCampaign from "@/models/DripCampaign";
import Form from "@/models/Form";
import LeadType from "@/models/LeadType";
import Tag from "@/models/Tag";

/** Counts one opened test and gives the names the test panel shows. The test itself runs in the browser and never comes here. */
export async function POST() {
  await connectDB();
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return fail("Unauthorized", 401);
  const blocked = await limitGuard(userId, "workflowTests");
  if (blocked) return blocked;
  const scope = await getScopeUserIds(userId);
  const [tags, forms, pipelines, drips]: any[][] = await Promise.all([
    Tag.find({ userId }).select("name").lean(),
    Form.find({ userId }).select("name native fields.label fields.required fields.type fields.options completionMessage").lean(),
    LeadType.find({ userId: { $in: scope } }).select("name").lean(),
    DripCampaign.find({ userId: { $in: scope } }).select("name").lean(),
  ]);
  await incrementUsage(userId, "workflowTests");
  const names = (list: any[]) => Object.fromEntries(list.map((x) => [String(x._id), x.name]));
  return Response.json({ success: true, tags: names(tags), forms: Object.fromEntries(forms.map((f) => [String(f._id), { name: f.name, native: f.native, fields: f.fields, completionMessage: f.completionMessage }])), pipelines: names(pipelines), drips: names(drips) });
}
