/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* =====================================================================
   GET /api/chats - UNIFIED TENANT VIEW WITH WABA ISOLATION
   Only chats where the contact wrote at least once
   ✅ search parameter — global live search (optimized for numbers & names)
   ===================================================================== */

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { digits } from "@/lib/chat-scope";
import { chatStates, cleanFilter, fits, noStates } from "@/lib/chat-state";
import { chatList } from "@/lib/chat-list";
import { chatView } from "@/lib/chat-view";
import Message from "@/models/Message";
import ChatTransfer from "@/models/ChatTransfer";
import { onlyChats } from "@/lib/rights";
import Contact from "@/models/Contact"; 
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const getCoreNumber = (phone: string) => {
  if (!phone) return "";
  let clean = phone.replace(/\D/g, "");
  if (clean.length === 12 && clean.startsWith("91")) clean = clean.substring(2);
  else if (clean.length === 11 && clean.startsWith("0")) clean = clean.substring(1);
  return clean;
};

// Helper to escape user input for regex
const escapeRegex = (text: string) => {
  return text.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
};

export async function GET(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id)
      return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const wabaId = searchParams.get("whatsappPhoneNumberId") || "";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");
    const skip = (page - 1) * limit;

    const search = searchParams.get("search") || "";

    const view = await chatView(session.user.id, wabaId);
    if (!view) return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 404 });
    if (view === "no") return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 403 });
    const { me: currentUser, team, userIds: userIdsArray, targets: targetUserIds, match: baseMatch } = view;

    // Everybody who wrote, newest chat first (lib/chat-list.ts), and who takes care of which chat; some people only see their own
    const [found, transfers, only] = await Promise.all([
      chatList(baseMatch as { $or: any[] }),
      ChatTransfer.find({ tenantId: team }).select("phone transferredTo").lean() as Promise<any[]>,
      onlyChats(currentUser, team),
    ]);
    const lastIn = new Map<string, number>(), lastAt = new Map(found.map((c) => [c.phone, c.at]));
    for (const c of found) lastIn.set(digits(c.phone), Math.max(lastIn.get(digits(c.phone)) || 0, c.lastIn));

    let allPhones = found.map((c) => c.phone);
    if (search) {
      const words = new RegExp(escapeRegex(search), "i");
      // Only digits: a number. Else also a name.
      const named = /^\d+$/.test(search) ? new Set<string>() : new Set((await Contact.find({ userId: { $in: targetUserIds }, name: words }).select("phone").lean()).map((c: any) => digits(c.phone)));
      allPhones = allPhones.filter((p) => words.test(p) || named.has(digits(p)));
    }

    // Open, Done or Blocked (only for one number)
    const filter = cleanFilter(searchParams.get("state"));
    const states = wabaId && wabaId !== "all" ? await chatStates(wabaId, lastIn) : noStates();
    const given = new Map<string, string>(transfers.map((t) => [digits(t.phone), String(t.transferredTo)]));
    if (only) allPhones = allPhones.filter((p) => only.has(digits(p)));
    const who = searchParams.get("who") || "", tag = (searchParams.get("tag") || "").trim();
    if (who) allPhones = allPhones.filter((p) => (who === "nobody" ? !given.has(digits(p)) : given.get(digits(p)) === (who === "me" ? session.user.id : who)));
    if (tag) {
      const tagged = new Set((await Contact.find({ userId: { $in: userIdsArray }, tags: tag }).select("phone").lean()).map((c: any) => digits(c.phone)));
      allPhones = allPhones.filter((p) => tagged.has(digits(p)));
    }
    // How many chats have a message nobody has read
    const unreadChats = [...states.unread.keys()].filter((p) => !states.blocked.has(p) && !states.later.has(p) && (!only || only.has(p))).length;
    if (filter !== "all") allPhones = allPhones.filter((p) => fits(filter, p, states));

    if (allPhones.length === 0)
      return NextResponse.json({ success: true, chats: [], hasMore: false, unreadChats });

    // Pinned chats come first, all on page 1; the others follow page by page
    const isPinned = (p: unknown) => states.pinned.has(digits(String(p)));
    const pinnedPhones = allPhones.filter(isPinned);
    allPhones = allPhones.filter((p) => !isPinned(p));
    const rest = allPhones.slice(skip, skip + limit), onPage = [...(page === 1 ? pinnedPhones.slice(0, 40) : []), ...rest];
    // Only the last message of these chats
    const lasts: any[] = !onPage.length ? [] : await Message.find({ $and: [baseMatch, { phone: { $in: onPage }, createdAt: { $in: onPage.map((p) => new Date(lastAt.get(p)!)) } }] }).select("phone contactName text direction messageType createdAt whatsappPhoneNumberId").lean();
    const rawChats: any[] = onPage.flatMap((p) => {
      const m = lasts.find((x) => x.phone === p && +new Date(x.createdAt) === lastAt.get(p));
      return m ? [{ _id: p, phone: p, name: m.contactName, lastMessage: m.text, lastDirection: m.direction, lastMessageType: m.messageType, updatedAt: m.createdAt, whatsappPhoneNumberId: m.whatsappPhoneNumberId }] : [];
    });

    // ✅ STEP 6: Deduplicate
    const uniqueChatsMap = new Map();
    rawChats.forEach((c) => {
      const coreId = getCoreNumber(c._id);
      if (!coreId) return;

      if (!uniqueChatsMap.has(coreId)) {
        uniqueChatsMap.set(coreId, { ...c });
      } else {
        const existing = uniqueChatsMap.get(coreId);
        let bestPhone = existing.phone;
        if (c.phone && c.phone.includes("+") && !existing.phone.includes("+")) {
          bestPhone = c.phone;
        }
        const bestChat =
          new Date(c.updatedAt) > new Date(existing.updatedAt) ? c : existing;
        uniqueChatsMap.set(coreId, { ...bestChat, _id: bestPhone, phone: bestPhone });
      }
    });

    const chats = Array.from(uniqueChatsMap.values()).sort(
      (a, b) => Number(isPinned(b.phone)) - Number(isPinned(a.phone)) || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    const hasMore = skip + rest.length < allPhones.length && rest.length === limit;

    // Saved names and tags. A number can be saved with + or without the country code; the exact one goes first
    const shown = chats.map((c) => digits(c.phone));
    const people: any[] = await Contact.find({ userId: { $in: userIdsArray }, phone: { $in: [...new Set(shown.flatMap((p) => [p, `+${p}`, p.slice(-10)]))] } }).select("phone name tags").lean();
    const saved = new Map(shown.map((p) => {
      const exact = people.filter((x) => digits(x.phone) === p), same = exact.length ? exact : people.filter((x) => digits(x.phone) === p.slice(-10));
      return [p, { contactName: same.map((x) => String(x.name || "").trim()).find((n) => n && n !== "Unknown") || "", tags: [...new Set<string>(exact.flatMap((x) => x.tags || []))].slice(0, 6) }];
    }));
    return NextResponse.json({ success: true, chats: chats.map((c) => ({ ...c, ...saved.get(digits(c.phone)), assignedTo: given.get(digits(c.phone)) || "", later: states.later.get(digits(c.phone)) || null, done: states.done.has(digits(c.phone)), blocked: states.blocked.has(digits(c.phone)), pinned: isPinned(c.phone), unread: states.unread.get(digits(c.phone)) || 0 })), hasMore, unreadChats });
  } catch (error) {
    console.error("Error in /api/chats:", error);
    return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 500 });
  }
}
