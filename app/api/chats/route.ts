/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* =====================================================================
   GET /api/chats - UNIFIED TENANT VIEW WITH WABA ISOLATION
   ✅ repliedOnly parameter — only shows chats where contact replied
   ✅ search parameter — global live search (optimized for numbers & names)
   ===================================================================== */

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { digits } from "@/lib/chat-scope";
import { chatStates, cleanFilter, fits, noStates } from "@/lib/chat-state";
import { chatMatch } from "@/lib/number-owners";
import Message from "@/models/Message";
import ChatTransfer from "@/models/ChatTransfer";
import { onlyChats } from "@/lib/rights";
import User from "@/models/User";
import Contact from "@/models/Contact"; 
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import mongoose from "mongoose";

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

    const repliedOnly = searchParams.get("repliedOnly") === "true";
    const search = searchParams.get("search") || "";

    const currentUser = await User.findById(session.user.id)
      .select("whatsappNumbers isTenant tenantId parentTenantId noRights")
      .lean();
    if (!currentUser)
      return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 404 });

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
          return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 403 });
        }
      }

      if (currentUser.isTenant && !targetUserIds.some((id) => id.equals(currentUser._id))) {
        targetUserIds.push(currentUser._id);
      }
    } else {
      targetUserIds = userIdsArray;
    }

    // ✅ STEP 3 + 4: this number's messages, also those another dashboard with the same number saved
    const baseMatch = await chatMatch(targetUserIds, userIdsArray, wabaId);

    // ✅ NEW: Build Search Filter (Optimized for Numbers & Names)
    let searchMatch = {};
    if (search) {
      const safeSearch = escapeRegex(search);
      const searchRegex = new RegExp(safeSearch, "i");
      
      // Check if the search query is purely numbers (fast phone search)
      const isNumericSearch = /^\d+$/.test(search);
      
      if (isNumericSearch) {
        // ✅ FAST PATH: If typing numbers, skip Contact DB and search Messages directly
        searchMatch = { phone: searchRegex };
      } else {
        // ✅ NAME PATH: Search Contacts collection for names
        const matchedContacts = await Contact.find({
          userId: { $in: targetUserIds },
          name: searchRegex
        }).select("phone").lean();
        
        const matchedPhones = matchedContacts.map(c => c.phone);
        
        searchMatch = {
          $or: [
            { phone: searchRegex },
            { phone: { $in: matchedPhones } }
          ]
        };
      }
    }

    // ✅ FIX: If repliedOnly, ONLY fetch phones with incoming messages
    const matchingPhones = await Message.distinct("phone", {
      $and: [baseMatch, searchMatch],
      direction: "in",
    }).lean();

    let allPhones: string[];

    if (repliedOnly) {
      allPhones = matchingPhones;
    } else {
      const outPhones = await Message.distinct("phone", {
        $and: [baseMatch, searchMatch],
        direction: "out",
      }).lean();
      allPhones = [...new Set([...matchingPhones, ...outPhones])];
    }

    // Open, Done or Blocked (only for one number)
    const filter = cleanFilter(searchParams.get("state"));
    const states = wabaId && wabaId !== "all" ? await chatStates(wabaId) : noStates();
    // Who takes care of which chat; some people only see their own
    const team = String(tenantIdToSearch || currentUser._id), given = new Map<string, string>();
    for (const t of (await ChatTransfer.find({ tenantId: team }).select("phone transferredTo").lean()) as any[]) given.set(digits(t.phone), String(t.transferredTo));
    const only = await onlyChats(currentUser, team);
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

    // ✅ STEP 5: Aggregate chats
    const aggregateMatch = { ...baseMatch, phone: { $in: allPhones } };

    // Pinned chats come first, all on page 1; the others follow page by page
    const isPinned = (p: unknown) => states.pinned.has(digits(String(p)));
    const pinnedPhones = allPhones.filter(isPinned);
    allPhones = allPhones.filter((p) => !isPinned(p));
    const listOf = (phones: string[], from: number, most: number) => (!phones.length ? [] : Message.aggregate([
      { $match: { ...aggregateMatch, phone: { $in: phones } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$phone",
          phone: { $first: "$phone" },
          name: { $first: "$contactName" },
          lastMessage: { $first: "$text" },
          lastDirection: { $first: "$direction" },
          lastMessageType: { $first: "$messageType" },
          updatedAt: { $first: "$createdAt" },
          whatsappPhoneNumberId: { $first: "$whatsappPhoneNumberId" },
        },
      },
      { $sort: { updatedAt: -1 } },
      { $skip: from },
      { $limit: most },
    ]));
    const [top, rest] = await Promise.all([page === 1 ? listOf(pinnedPhones, 0, 40) : [], listOf(allPhones, skip, limit)]);
    const rawChats: any[] = [...top, ...rest];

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

    const shown = chats.map((c) => digits(c.phone)), people: any[] = await Contact.find({ userId: { $in: userIdsArray }, phone: { $in: shown.flatMap((p) => [p, `+${p}`]) }, "tags.0": { $exists: true } }).select("phone tags").lean();
    const tagsOf = new Map<string, string[]>();
    for (const p of people) tagsOf.set(digits(p.phone), [...new Set([...(tagsOf.get(digits(p.phone)) || []), ...p.tags])].slice(0, 6));
    return NextResponse.json({ success: true, chats: chats.map((c) => ({ ...c, tags: tagsOf.get(digits(c.phone)) || [], assignedTo: given.get(digits(c.phone)) || "", later: states.later.get(digits(c.phone)) || null, done: states.done.has(digits(c.phone)), blocked: states.blocked.has(digits(c.phone)), pinned: isPinned(c.phone), unread: states.unread.get(digits(c.phone)) || 0 })), hasMore, unreadChats });
  } catch (error) {
    console.error("Error in /api/chats:", error);
    return NextResponse.json({ success: false, chats: [], hasMore: false }, { status: 500 });
  }
}
