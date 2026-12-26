/* =====================================================================
   FREE-TEXT SEND FROM CHAT - BULLETPROOF OWNER FINDER
   ===================================================================== */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { keepFile } from "@/lib/chat-file-store";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Message from "@/models/Message";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import mongoose from "mongoose";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { getChatScope } from "@/lib/chat-scope";
import { chatFile } from "@/lib/chat-files";
import { chargeNormalMessage } from "@/lib/normal-messages";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session?.user?.id)
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );

    const scope = await getChatScope();
    const user = await User.findById(session.user.id);
    if (!user)
      return NextResponse.json(
        { success: false, message: "User not found" },
        { status: 404 }
      );

    let payer = user;
    if (user.parentTenantId) {
      const p = await User.findOne({ tenantId: user.parentTenantId });
      if (p) payer = p;
    }

    const ct = req.headers.get("content-type") || "";
    let isVoice = false;
    let phone = "",
      text = "",
      file: File | null = null,
      whatsappPhoneNumberId = "",
      replyTo = "";

    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      phone = (fd.get("phone") as string) || "";
      text = (fd.get("text") as string) || "";
      file = fd.get("file") as File | null;
      isVoice = fd.get("voice") === "1" && !!file?.type?.startsWith("audio/");
      whatsappPhoneNumberId = (fd.get("whatsappPhoneNumberId") as string) || "";
      replyTo = String(fd.get("replyTo") || "");
    } else {
      const body = await req.json();
      phone = body.phone || "";
      text = body.text || "";
      whatsappPhoneNumberId = body.whatsappPhoneNumberId || "";
      replyTo = String(body.replyTo || "");
    }

    if (!phone)
      return NextResponse.json(
        { success: false, message: "Phone is required" },
        { status: 400 }
      );

    if (scope?.only && !scope.only.has(phone.replace(/\D/g, ""))) return NextResponse.json({ success: false, message: "This chat belongs to another person of your team." }, { status: 403 });

    // ─── ✅ BULLETPROOF OWNER FINDER ───────────────────────────────────
    let PHONE_NUMBER_ID = "";
    let ACCESS_TOKEN = "";
    let messageOwnerId = session.user.id; // Default to logged in user

    if (whatsappPhoneNumberId) {
      // 1. Check if the current user owns this number
      const ownNumber = user.whatsappNumbers?.find((n: any) => n.whatsappPhoneNumberId === whatsappPhoneNumberId);
      
      if (ownNumber) {
        // User owns it
        PHONE_NUMBER_ID = ownNumber.whatsappPhoneNumberId || "";
        ACCESS_TOKEN = ownNumber.whatsappAccessToken || user.whatsappAccessToken || "";
        messageOwnerId = session.user.id;
      } else {
        // 2. Someone else in the same team has it. Never a number of another account.
        const team = user.isTenant ? String(user.tenantId || user._id) : user.parentTenantId ? String(user.parentTenantId) : null;
        const owner = !team ? null : await User.findOne({
          "whatsappNumbers.whatsappPhoneNumberId": whatsappPhoneNumberId,
          $or: [{ tenantId: team, isTenant: true }, { parentTenantId: team }],
        }).select("_id whatsappNumbers whatsappAccessToken");

        if (owner) {
          const subNum = owner.whatsappNumbers.find((n: any) => n.whatsappPhoneNumberId === whatsappPhoneNumberId);
          if (subNum) {
            PHONE_NUMBER_ID = subNum.whatsappPhoneNumberId || "";
            ACCESS_TOKEN = subNum.whatsappAccessToken || owner.whatsappAccessToken || "";
            
            // ✅ CRITICAL: Save the message under the EXACT owner's ID
            messageOwnerId = owner._id.toString(); 
          }
        }
      }
    } else {
      // Fallback to active number if no specific ID was passed
      const activeNum = user.whatsappNumbers?.find((n: any) => n.isActive);
      if (activeNum) {
        PHONE_NUMBER_ID = activeNum.whatsappPhoneNumberId || "";
        ACCESS_TOKEN = activeNum.whatsappAccessToken || user.whatsappAccessToken || "";
      } else {
        PHONE_NUMBER_ID = user.whatsappPhoneNumberId || payer.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || "";
        ACCESS_TOKEN = user.whatsappAccessToken || payer.whatsappAccessToken || process.env.META_ACCESS_TOKEN || "";
      }
    }

    if (!PHONE_NUMBER_ID || !ACCESS_TOKEN) {
      return NextResponse.json(
        { success: false, message: "WhatsApp credentials not configured for this number." },
        { status: 400 }
      );
    }
    // ─────────────────────────────────────────────────────────────────

    const sPhone = phone.replace(/\+/g, "");
    // Only a message of this same chat can be answered
    if (replyTo && !(await Message.exists({ whatsappMessageId: replyTo, phone: { $in: [sPhone, `+${sPhone}`] } }))) replyTo = "";

    // ── Upload media if attached ──
    let mediaId: string | null = null;
    let mediaType: string = "document";

    if (isVoice) {
      const blocked = await limitGuard(session.user.id, "voiceNotes");
      if (blocked) return blocked;
    }

    if (file && !isVoice) {
      const checked = chatFile(file.name, file.type, file.size);
      if ("error" in checked) return NextResponse.json({ success: false, message: checked.error }, { status: 400 });
      // Windows often gives Word and Excel files no type, and WhatsApp refuses those
      if (checked.mime !== file.type) file = new File([file], file.name, { type: checked.mime });
    }

    if (file) {
      if (file.type?.startsWith("image/")) mediaType = "image";
      else if (file.type?.startsWith("video/")) mediaType = "video";
      else if (/^audio\/(ogg|mpeg|mp4|aac|amr)/.test(file.type || "")) mediaType = "audio";
      else mediaType = "document";

      const mfd = new FormData();
      mfd.append("file", file);
      mfd.append("messaging_product", "whatsapp");
      const ur = await fetch(
        `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/media`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${ACCESS_TOKEN}` },
          body: mfd,
        }
      );
      const ud = await ur.json();
      if (!ur.ok || !ud.id) {
        return NextResponse.json(
          { success: false, message: ud.error?.message || "Media upload failed" },
          { status: 500 }
        );
      }
      mediaId = ud.id;
      await keepFile(ud.id, new Uint8Array(await file.arrayBuffer()), file.type);
    }

    // ── Build message payload for Meta's schema ──
    let mp: any;

    if (mediaId) {
      const mediaObj: any = { id: mediaId };
      // Shown as a voice note, not as a music file
      if (isVoice && file?.type?.startsWith("audio/ogg")) mediaObj.voice = true;
      // Without it the customer gets a file called "Untitled"
      if (mediaType === "document" && file) {
        mediaObj.filename = file.name.slice(0, 240);
        if (text.trim()) mediaObj.caption = text.trim();
      }
      if ((mediaType === "image" || mediaType === "video") && text.trim()) {
        mediaObj.caption = text.trim();
      }
      mp = {
        messaging_product: "whatsapp",
        to: sPhone,
        type: mediaType,
        [mediaType]: mediaObj,
      };
    } else {
      mp = {
        messaging_product: "whatsapp",
        to: sPhone,
        type: "text",
        text: {
          body: text,
          preview_url: false,
        },
      };
    }

    if (replyTo) mp.context = { message_id: replyTo };

    // ── Send to Meta ──
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(mp),
      }
    );
    const data = await response.json();

    if (!response.ok) {
      console.error("❌ WhatsApp Send Error:", JSON.stringify(data, null, 2));
      return NextResponse.json(
        { success: false, message: data.error?.message || "Failed to send" },
        { status: 400 }
      );
    }

    // ── Save to DB for chat display ──
    try {
      let displayText = text;
      if (mediaType === "document" && file) {
        displayText = text.trim() ? `${file.name}\n${text.trim()}` : file.name || "Document";
      }

      await Message.create({
        userId: new mongoose.Types.ObjectId(messageOwnerId), // ✅ Saves under the exact owner
        phone: sPhone,
        text: displayText || "",
        direction: "out",
        messageType: mediaId ? mediaType : "text",
        mediaUrl: mediaId,
        whatsappMessageId: data?.messages?.[0]?.id || null,
        status: "sent",
        ...(replyTo ? { replyToId: replyTo } : {}),
        whatsappPhoneNumberId: PHONE_NUMBER_ID,
        sentBy: String((session.user as any).originalId || session.user.id),
      });
    } catch (dbErr) {
      console.error("⚠️ DB save failed:", dbErr);
    }

    await chargeNormalMessage(messageOwnerId, sPhone, isVoice ? "Live Chat Voice Note Charge" : mediaId ? "Live Chat File Charge" : "Live Chat Message Charge", { from: "chat" });
    if (isVoice) incrementUsage(session.user.id, "voiceNotes").catch(() => {});
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const m = error instanceof Error ? error.message : "Unknown error";
    console.error("❌ Send Error:", m);
    return NextResponse.json({ success: false, message: m }, { status: 500 });
  }
}
