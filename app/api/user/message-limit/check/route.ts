/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import Campaign from "@/models/Campaign";
import User from "@/models/User";
import { fail, getChatScope } from "@/lib/chat-scope";
import { campaignNumber, checkCampaign, checkLimit } from "@/lib/message-limit";

/** Is there enough daily limit left? Body: { campaignId } for a saved campaign, or { phones } while making one. */
export async function POST(req: Request) {
  try {
    const scope = await getChatScope();
    if (!scope) return fail("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const user: any = await User.findById(scope.userId).lean();
    const payer: any = user?.parentTenantId ? await User.findOne({ tenantId: user.parentTenantId }).lean() : null;

    let campaign: any = null;
    if (body.campaignId) {
      if (!mongoose.isValidObjectId(body.campaignId)) return fail("Campaign not found", 404);
      campaign = await Campaign.findOne({ _id: String(body.campaignId), userId: scope.userId }).select("phoneNumbers senderPhoneId").lean();
      if (!campaign) return fail("Campaign not found", 404);
    } else if (!Array.isArray(body.phones)) return fail("phones or campaignId is required");

    const number = campaignNumber(campaign, user, payer);
    if (!number) return fail("WhatsApp number not connected", 400);
    const check = campaign ? await checkCampaign(campaign, number) : await checkLimit(number, body.phones);
    return Response.json({ success: true, check });
  } catch (e: any) {
    console.error("[message-limit/check]", e?.message);
    return fail("Could not check the message limit", 500);
  }
}
