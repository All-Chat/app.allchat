/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import User from "@/models/User";
import { apiUserId, UNAUTHORIZED } from "@/lib/integrations/api-auth";

/** GET /api/v1/me: checks an API key (used by Zapier/Make "test connection"). */
export async function GET(req: Request) {
  const userId = await apiUserId(req);
  if (!userId) return UNAUTHORIZED();
  const user: any = await User.findById(userId).select("name email whatsappNumbers whatsappPhoneNumberId").lean();
  return NextResponse.json({
    success: true,
    account: {
      id: userId,
      name: user?.name || "",
      email: user?.email || "",
      whatsappNumbers: (user?.whatsappNumbers || []).map((n: any) => ({
        phoneNumberId: n.whatsappPhoneNumberId || n.phoneNumberId,
        name: n.name || "",
        displayNumber: n.displayPhoneNumber || n.phoneNumber || "",
      })),
    },
  });
}
