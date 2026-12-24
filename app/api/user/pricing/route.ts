/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { countriesFor } from "@/lib/billing";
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
    return NextResponse.json({ success: true, enabledCountries: await countriesFor(payer) });
  } catch (error) {
    console.error("Error fetching pricing:", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
