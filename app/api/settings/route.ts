/* eslint-disable @typescript-eslint/no-explicit-any */
import { publicMetaApp } from "@/lib/meta-app";
import { NextResponse } from "next/server";
import { publicNumber } from "@/lib/mask";
import { termsNeeded } from "@/lib/terms-status";
import { effectiveSidebar } from "@/lib/sidebar-access";
import { connectDB } from "@/lib/mongodb";
import BillingProfile from "@/models/BillingProfile";
import User from "@/models/User";
import { isManager } from "@/lib/team-levels";
import { countriesFor } from "@/lib/billing";
import { planAccessOf } from "@/lib/plans";
import { CANT_CONNECT, ruleFor } from "@/lib/number-rule";
import { refreshShared } from "@/lib/shared-numbers";
import SettingsRequest from "@/models/SettingsRequest";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkLimit } from "@/lib/limits";
import mongoose from "mongoose";

export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const user = await User.findById(session.user.id).lean();
    if (!user) return NextResponse.json({ message: "User not found" }, { status: 404 });

    let billingUser = user;
    if (user.parentTenantId) {
      const parent = await User.findOne({ tenantId: user.parentTenantId }).lean();
      if (parent) billingUser = parent;
    }

    const latestRequest = await SettingsRequest.findOne({ userId: session.user.id }).sort({ createdAt: -1 }).lean();

    return NextResponse.json({
      success: true,
      settings: {
        wabaId: user.wabaId || "",
        whatsappPhoneNumberId: user.whatsappPhoneNumberId || "",
        whatsappAccessToken: user.whatsappAccessToken ? `${user.whatsappAccessToken.substring(0, 5)}${"*".repeat(15)}${user.whatsappAccessToken.slice(-4)}` : "",
        hasRealToken: !!user.whatsappAccessToken,
        whatsappNumbers: (user.whatsappNumbers || []).map((n: any) => publicNumber(n)),
        balance: billingUser.balance || 0,
        totalRecharged: billingUser.totalRecharged || 0,
        pendingRequest: latestRequest ? { status: latestRequest.status, createdAt: latestRequest.createdAt } : null,
        googleSheetId: user.googleSheetId || null,
        hideIntegrations: user.hideIntegrations || false,
        // Every country with its price; sub-users pay the prices of the main account
        enabledCountries: await countriesFor(billingUser),
        isReseller: !!(user as any).isReseller,
        // A sub-user, at any level, who may have users of its own
        canAddUsers: isManager(user),
        // Locked pages then say where a bigger plan can be bought
        canChangePlan: !!(user as any).planId && planAccessOf(user) === "show",
        // "shared" = uses the number of the account above and can't connect an own one
        numberRule: (await ruleFor(user)).mode,
        // Which Meta app "Connect with Meta" opens: the white label client's own, or ours
        metaApp: await publicMetaApp(String(user._id)),
        termsPending: await (async () => {
          const originalId = (session.user as any).originalId;
          const me: any = originalId && String(originalId) !== String(session.user.id)
            ? await User.findById(originalId).select("name isReseller termsAccepted resellerTermsAccepted").lean()
            : user;
          const n = termsNeeded(me);
          return n.terms || n.reseller;
        })(),
        // The order of the menu, chosen by the AllChat admin for everybody
        menuOrder: (await BillingProfile.findById("allchat").select("menuOrder").lean<any>())?.menuOrder || null,
        ...effectiveSidebar(user, user.parentTenantId ? billingUser : null),
      },
    });
  } catch (error) {
    console.error("Error fetching settings:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { name, wabaId, whatsappPhoneNumberId, whatsappAccessToken } = body;

    const user = await User.findById(session.user.id);
    if (!user) return NextResponse.json({ message: "User not found" }, { status: 404 });

    if ((await ruleFor(user)).mode === "shared") return NextResponse.json({ message: CANT_CONNECT }, { status: 403 });

    const limitCheck = await checkLimit(session.user.id, "whatsappNumbers");
    if (!limitCheck.allowed) {
      return NextResponse.json({ message: `WhatsApp Number limit reached. You can only add ${limitCheck.limit} numbers.` }, { status: 429 });
    }

    const existingPending = await SettingsRequest.findOne({ userId: session.user.id, status: "pending" });
    if (existingPending) {
      return NextResponse.json({ message: "You already have a pending request. Please wait for admin approval." }, { status: 400 });
    }

    await SettingsRequest.create({
      userId: session.user.id,
      userName: user.name,
      requestType: "add",
      name: name || "New WhatsApp Number",
      wabaId: wabaId?.trim() || null,
      whatsappPhoneNumberId: whatsappPhoneNumberId?.trim() || null,
      whatsappAccessToken: whatsappAccessToken && !whatsappAccessToken.includes("*") ? whatsappAccessToken.trim() : null,
    });

    return NextResponse.json({ success: true, message: "Request to add new number sent to admin for approval." });
  } catch (error) {
    console.error("Error adding number:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { numberId, name, wabaId, whatsappPhoneNumberId, whatsappAccessToken } = body;

    const user = await User.findById(session.user.id);
    if (!user) return NextResponse.json({ message: "User not found" }, { status: 404 });

    const existingPending = await SettingsRequest.findOne({ userId: session.user.id, status: "pending" });
    if (existingPending) {
      return NextResponse.json({ message: "You already have a pending request. Please wait for admin approval." }, { status: 400 });
    }

    const numberToEdit = user.whatsappNumbers.find((n: any) => n._id.toString() === numberId);
    if (!numberToEdit) return NextResponse.json({ message: "Number not found" }, { status: 404 });
    if ((numberToEdit as any).sharedFrom) return NextResponse.json({ message: "This number is shared by your main account. Ask them to change it." }, { status: 403 });

    await SettingsRequest.create({
      userId: session.user.id,
      userName: user.name,
      requestType: "edit", 
      numberId: new mongoose.Types.ObjectId(numberId), 
      name: name || "WhatsApp Number",
      wabaId: wabaId?.trim() || null,
      whatsappPhoneNumberId: whatsappPhoneNumberId?.trim() || null,
      whatsappAccessToken: whatsappAccessToken && !whatsappAccessToken.includes("*") ? whatsappAccessToken.trim() : null,
    });

    return NextResponse.json({ success: true, message: "Request to edit number sent to admin for approval." });
  } catch (error) {
    console.error("Error editing number:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const { numberId } = await req.json();
    const user = await User.findById(session.user.id);
    if (!user) return NextResponse.json({ message: "User not found" }, { status: 404 });

    const selectedNumber = user.whatsappNumbers.find((n: any) => n._id.toString() === numberId);
    if (!selectedNumber) return NextResponse.json({ message: "Number not found" }, { status: 404 });

    user.whatsappNumbers.forEach((n: any) => n.isActive = false);
    selectedNumber.isActive = true;

    user.wabaId = selectedNumber.wabaId;
    user.whatsappPhoneNumberId = selectedNumber.whatsappPhoneNumberId;
    user.whatsappAccessToken = selectedNumber.whatsappAccessToken;

    await user.save();
    return NextResponse.json({ success: true, message: `Switched active number to ${selectedNumber.name}` });
  } catch (error) {
    console.error("Error switching number:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const numberId = searchParams.get("numberId");

    if (!numberId) return NextResponse.json({ message: "Number ID is required" }, { status: 400 });

    const user = await User.findById(session.user.id);
    if (!user) return NextResponse.json({ message: "User not found" }, { status: 404 });

    const numberToDelete = user.whatsappNumbers.find((n: any) => n._id.toString() === numberId);
    if (!numberToDelete) return NextResponse.json({ message: "Number not found" }, { status: 404 });
    if ((numberToDelete as any).sharedFrom) return NextResponse.json({ message: "This number is shared by your main account. Ask them to remove it." }, { status: 403 });

    const wasActive = numberToDelete.isActive;
    user.whatsappNumbers = user.whatsappNumbers.filter((n: any) => n._id.toString() !== numberId) as any;

    if (wasActive) {
      if (user.whatsappNumbers.length > 0) {
        user.whatsappNumbers[0].isActive = true;
        user.wabaId = user.whatsappNumbers[0].wabaId;
        user.whatsappPhoneNumberId = user.whatsappNumbers[0].whatsappPhoneNumberId;
        user.whatsappAccessToken = user.whatsappNumbers[0].whatsappAccessToken;
      } else {
        user.wabaId = null;
        user.whatsappPhoneNumberId = null;
        user.whatsappAccessToken = null;
      }
    }

    await user.save();
    // Team users who had it from this account lose it too
    await refreshShared(user._id).catch((e) => console.error("[shared numbers]", e));
    return NextResponse.json({ success: true, message: "Number deleted successfully" });
  } catch (error) {
    console.error("Error deleting number:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
