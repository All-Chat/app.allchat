/* eslint-disable @typescript-eslint/no-explicit-any */
/* =====================================================================
   GET /api/chat - UNIFIED TENANT VIEW + TRANSFERRED CHATS PERMISSIONS
   ✅ FIX: Only returns messages if contact has replied (has incoming)
   ===================================================================== */

import { sentVariables } from "@/lib/sent-variables";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { chatView } from "@/lib/chat-view";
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

    const view = await chatView(session.user.id, wabaId);
    if (!view) return NextResponse.json({ success: false, messages: [] }, { status: 404 });
    if (view === "no") return NextResponse.json({ success: false, messages: [] }, { status: 403 });
    const { me, team, targets, match: allowed } = view;

    const [only, transferRecord] = await Promise.all([
      onlyChats(me, team),
      // Was this chat given to the current user?
      ChatTransfer.findOne({ tenantId: team, phone }).select("transferredTo").lean() as Promise<any>,
    ]);
    if (only && !only.has(phone.replace(/\D/g, ""))) return NextResponse.json({ success: false, messages: [], message: "This chat belongs to another person of your team." }, { status: 403 });
    const isTransferredToMe = transferRecord && String(transferRecord.transferredTo) === session.user.id;

    // ✅ STEP 5: Build the Database Filter
    const filter: Record<string, unknown> = {
      phone: phone,
      $or: [...allowed.$or, ...(isTransferredToMe ? [{ userId: { $in: targets } }] : [])],
    };

    // ✅ STEP 6: Fetch messages
    // Live Chat asks for the newest ones only (`limit`), and for older ones when somebody scrolls up (`before`)
    const most = Math.min(5000, Math.max(0, Number(searchParams.get("limit")) || 0)), before = new Date(searchParams.get("before") || NaN);
    if (!isNaN(+before)) filter.createdAt = { $lt: before };
    // Live Chat can open any contact of this account's own numbers (e.g. from a report), others only show people who wrote
    const openAny = searchParams.get("all") === "1" && view.hasNumber;
    const [hasReplied, found, starred] = await Promise.all([
      openAny || Message.exists({ phone, direction: "in", ...allowed }),
      most ? Message.find(filter).sort({ createdAt: -1 }).limit(most + 1).lean().then((l) => l.reverse()) : Message.find(filter).sort({ createdAt: 1 }).lean(),
      ChatStar.find({ tenantId: team, phone: phone.replace(/\D/g, "") }).select("key").lean<{ key: string }[]>(),
    ]);
    if (!hasReplied) return NextResponse.json({ success: true, messages: [] });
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

    const stars = new Set(starred.map((s) => s.key));
    const writers = [...new Set(messages.map((m) => m.sentBy).filter((id): id is string => !!id && mongoose.isValidObjectId(id)))];
    const [values, people] = await Promise.all([sentVariables(messages), writers.length ? User.find({ _id: { $in: writers } }).select("name").lean() : []]);
    const names = new Map(people.map((u: any) => [String(u._id), u.name]));
    const mapped = messages.map((m) => ({
      byName: m.sentBy ? names.get(m.sentBy) || undefined : m.direction === "out" && m.source === "phone-app" ? "WhatsApp Business app" : undefined,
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
