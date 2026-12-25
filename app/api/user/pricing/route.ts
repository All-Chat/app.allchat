/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { countriesFor } from "@/lib/billing";
import { codeOf } from "@/lib/phone";
import User from "@/models/User";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false }, { status: 401 });

    const user = await User.findById(session.user.id).lean<any>();
    if (!user) return NextResponse.json({ success: false }, { status: 404 });

    // Sub-users pay from the main account, at its prices
    const payer = user.parentTenantId ? (await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).lean<any>()) || user : user;
    // Lists start with the country of the account's own WhatsApp number
    const numbers = [...(user.whatsappNumbers || []), ...(payer.whatsappNumbers || [])];
    const number = numbers.find((n: any) => n.isActive && /\d{8}/.test(String(n.displayPhoneNumber || "").replace(/\D/g, ""))) || numbers.find((n: any) => /\d{8}/.test(String(n.displayPhoneNumber || "").replace(/\D/g, "")));
    return NextResponse.json({ success: true, enabledCountries: await countriesFor(payer), own: number ? codeOf(number.displayPhoneNumber) : "" });
  } catch (error) {
    console.error("Error fetching pricing:", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
