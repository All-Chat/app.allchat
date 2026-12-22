/* eslint-disable @typescript-eslint/no-explicit-any */
/* =====================================================================
   GET /api/chat - UNIFIED TENANT VIEW + TRANSFERRED CHATS PERMISSIONS
   ✅ FIX: Only returns messages if contact has replied (has incoming)
   ===================================================================== */

import { sentVariables } from "@/lib/sent-variables";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Message from "@/models/Message";
import User from "@/models/User";
import ChatTransfer from "@/models/ChatTransfer";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import mongoose from "mongoose";

export async function GET(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ success: false, messages: [] }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let phone = searchParams.get("phone") || "";
    const wabaId = searchParams.get("whatsappPhoneNumberId") || "";

    if (!phone) {
      return NextResponse.json({ success: false, messages: [] }, { status: 400 });
    }
    phone = phone.replace(/\+/g, "");

    const currentUser = await User.findById(session.user.id)
      .select("whatsappNumbers isTenant tenantId parentTenantId")
      .lean();
    if (!currentUser) {
      return NextResponse.json({ success: false, messages: [] }, { status: 404 });
    }

    // ✅ STEP 1: Resolve ALL Tenant Users
    const userIdsArray: mongoose.Types.ObjectId[] = [currentUser._id];
    let tenantIdToSearch = null;

    if (currentUser.isTenant) tenantIdToSearch = currentUser.tenantId || currentUser._id.toString();
    else if (currentUser.parentTenantId) tenantIdToSearch = currentUser.parentTenantId;

    if (tenantIdToSearch) {
      const tenantUser = await User.findOne({ tenantId: tenantIdToSearch, isTenant: true }).select("_id").lean();
      if (tenantUser && !userIdsArray.some((id) => id.equals(tenantUser._id)))
        userIdsArray.push(tenantUser._id);

      const subUsers = await User.find({ parentTenantId: tenantIdToSearch }).select("_id").lean();
      subUsers.forEach((u) => {
        if (!userIdsArray.some((id) => id.equals(u._id))) userIdsArray.push(u._id);
      });
    }

    // ✅ STEP 2: Resolve Target Users for the selected WABA
    let targetUserIds: mongoose.Types.ObjectId[] = [];

    if (wabaId && wabaId !== "all") {
      const owners = await User.find({
        _id: { $in: userIdsArray },
        "whatsappNumbers.whatsappPhoneNumberId": wabaId,
      }).select("_id").lean();

      if (owners.length > 0) {
        targetUserIds = owners.map((o) => o._id);
      } else {
        const adminOwnsIt = currentUser.whatsappNumbers?.some(
          (n: any) => n.whatsappPhoneNumberId === wabaId
        );
        if (adminOwnsIt) {
          targetUserIds = [currentUser._id];
        } else {
          const globalOwner = await User.findOne({
            "whatsappNumbers.whatsappPhoneNumberId": wabaId,
          }).select("_id").lean();
          if (globalOwner) {
            targetUserIds = [globalOwner._id];
          } else {
            return NextResponse.json({ success: false, messages: [] }, { status: 403 });
          }
        }
      }

      if (currentUser.isTenant && !targetUserIds.some((id) => id.equals(currentUser._id))) {
        targetUserIds.push(currentUser._id);
      }
    } else {
      targetUserIds = userIdsArray;
    }

    // ✅ STEP 3: Check if this chat was transferred to the current user
    const transferRecord = await ChatTransfer.findOne({ phone }).lean();
    const isTransferredToMe =
      transferRecord && transferRecord.transferredTo.toString() === session.user.id;

    // ✅ STEP 4: WABA Isolation Filter
    const wabaIsolationFilter = wabaId && wabaId !== "all"
      ? {
          $or: [
            { whatsappPhoneNumberId: { $exists: false } },
            { whatsappPhoneNumberId: null },
            { whatsappPhoneNumberId: "" },
            { whatsappPhoneNumberId: wabaId },
          ],
        }
      : {};

    // ✅ FIX: Check if the contact has replied (has at least one incoming message)
    // If not, return empty — they shouldn't be in chat view
    const hasReplied = await Message.exists({
      phone: phone,
      direction: "in",
      userId: { $in: targetUserIds },
      ...wabaIsolationFilter,
    });

    // Live Chat can open any contact (e.g. from a report), even one who never replied.
    // Only for this account's own numbers.
    const openAny =
      !hasReplied &&
      searchParams.get("all") === "1" &&
      !!(await User.exists({ _id: { $in: userIdsArray }, "whatsappNumbers.whatsappPhoneNumberId": wabaId }));

    if (!hasReplied && !openAny) {
      return NextResponse.json({ success: true, messages: [] });
    }

    // ✅ STEP 5: Build the Database Filter
    let filter: Record<string, unknown> = { phone: phone };

    if (wabaId && wabaId !== "all") {
      filter = {
        phone: phone,
        $or: [
          { whatsappPhoneNumberId: wabaId },
          {
            userId: { $in: targetUserIds },
            whatsappPhoneNumberId: { $in: [null, undefined, ""] },
          },
          ...(isTransferredToMe ? [{ userId: { $in: targetUserIds } }] : []),
        ],
      };
    } else {
      filter = {
        phone: phone,
        userId: { $in: targetUserIds },
      };
    }

    // ✅ STEP 6: Fetch messages
    const messages = await Message.find(filter).sort({ createdAt: 1 }).lean();

    const values = await sentVariables(messages);

    const mapped = messages.map((m) => ({
      _id: m._id,
      phone: m.phone,
      text: m.text,
      direction: m.direction,
      messageType: m.messageType,
      mediaUrl: m.mediaUrl,
      contactName: m.contactName,
      createdAt: m.createdAt,
      timestamp: m.createdAt,
      whatsappMessageId: m.whatsappMessageId,
      status: m.status,
      error: m.error || undefined,
      templateName: m.templateName || undefined,
      templateHeaderType: m.templateHeaderType || undefined,
      templateHeaderText: m.templateHeaderText || undefined,
      templateBodyText: m.templateBodyText || undefined,
      templateVariables: m.templateVariables?.length ? m.templateVariables : values.get(String(m.whatsappMessageId)),
      templateFooter: m.templateFooter || undefined,
      templateButtons: m.templateButtons || undefined,
      templateLanguage: m.templateLanguage || undefined,
      whatsappPhoneNumberId: m.whatsappPhoneNumberId || undefined,
      fromPhone: m.fromPhone || undefined,
      senderNumber: m.senderNumber || undefined,
    }));

    return NextResponse.json({ success: true, messages: mapped });
  } catch (error) {
    console.error("Error in /api/chat:", error);
    return NextResponse.json({ success: false, messages: [] }, { status: 500 });
  }
}
