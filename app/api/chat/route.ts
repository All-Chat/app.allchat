/* eslint-disable @typescript-eslint/no-explicit-any */
/* =====================================================================
   GET /api/chat - UNIFIED TENANT VIEW + TRANSFERRED CHATS PERMISSIONS
   ✅ FIX: Only returns messages if contact has replied (has incoming)
   ===================================================================== */

import { sentVariables } from "@/lib/sent-variables";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { chatMatch } from "@/lib/number-owners";
import Message from "@/models/Message";
import { onlyChats } from "@/lib/rights";
import User from "@/models/User";
import ChatStar from "@/models/ChatStar";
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
      .select("whatsappNumbers isTenant tenantId parentTenantId noRights")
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
          // Never another account's number
          return NextResponse.json({ success: false, messages: [] }, { status: 403 });
        }
      }

      if (currentUser.isTenant && !targetUserIds.some((id) => id.equals(currentUser._id))) {
        targetUserIds.push(currentUser._id);
      }
    } else {
      targetUserIds = userIdsArray;
    }

    const only = await onlyChats(currentUser, String(tenantIdToSearch || currentUser._id));
    if (only && !only.has(phone.replace(/\D/g, ""))) return NextResponse.json({ success: false, messages: [], message: "This chat belongs to another person of your team." }, { status: 403 });

    // ✅ STEP 3: Check if this chat was transferred to the current user
    const transferRecord = await ChatTransfer.findOne({ tenantId: String(tenantIdToSearch || currentUser._id), phone }).lean();
    const isTransferredToMe =
      transferRecord && transferRecord.transferredTo.toString() === session.user.id;

    // ✅ STEP 4: this number's messages, also those another dashboard with the same number saved
    const allowed = await chatMatch(targetUserIds, userIdsArray, wabaId);

    // ✅ FIX: Check if the contact has replied (has at least one incoming message)
    // If not, return empty — they shouldn't be in chat view
    const hasReplied = await Message.exists({
      phone: phone,
      direction: "in",
      ...allowed,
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
    const filter: Record<string, unknown> = {
      phone: phone,
      $or: [...allowed.$or, ...(isTransferredToMe ? [{ userId: { $in: targetUserIds } }] : [])],
    };

    // ✅ STEP 6: Fetch messages
    // Live Chat asks for the newest ones only (`limit`), and for older ones when somebody scrolls up (`before`)
    const most = Math.min(5000, Math.max(0, Number(searchParams.get("limit")) || 0)), before = new Date(searchParams.get("before") || NaN);
    if (!isNaN(+before)) filter.createdAt = { $lt: before };
    const found = most ? (await Message.find(filter).sort({ createdAt: -1 }).limit(most + 1).lean()).reverse() : await Message.find(filter).sort({ createdAt: 1 }).lean();
    const older = !!most && found.length > most;
    if (older) found.shift();
    // Each dashboard with the number has its own copy of an incoming message: show it once
    const seen = new Set<string>();
    const messages = found.filter((m) => {
      const id = m.direction === "in" ? m.whatsappMessageId : null;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });

    const values = await sentVariables(messages);
    const stars = new Set((await ChatStar.find({ tenantId: String(tenantIdToSearch || currentUser._id), phone: phone.replace(/\D/g, "") }).select("key").lean<{ key: string }[]>()).map((s) => s.key));

    const writers = [...new Set(messages.map((m) => m.sentBy).filter((id): id is string => !!id && mongoose.isValidObjectId(id)))];
    const names = new Map((writers.length ? await User.find({ _id: { $in: writers } }).select("name").lean() : []).map((u: any) => [String(u._id), u.name]));
    const mapped = messages.map((m) => ({
      byName: m.sentBy ? names.get(m.sentBy) || undefined : undefined,
      source: m.direction === "out" ? m.source || undefined : undefined,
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
      replyToId: m.replyToId || undefined,
      reactionIn: m.reactionIn || undefined,
      reactionOut: m.reactionOut || undefined,
      starred: stars.has(String(m.whatsappMessageId || m._id)) || undefined,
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

    return NextResponse.json({ success: true, messages: mapped, older });
  } catch (error) {
    console.error("Error in /api/chat:", error);
    return NextResponse.json({ success: false, messages: [] }, { status: 500 });
  }
}
