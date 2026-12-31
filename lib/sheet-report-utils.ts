/* eslint-disable @typescript-eslint/no-explicit-any */
import SheetCampaign from "@/models/SheetCampaign";
import SheetSyncConfig from "@/models/SheetSyncConfig";
import SheetMessage from "@/models/SheetMessage";
import Message from "@/models/Message";

const normalizePhone = (p: string) => String(p || "").replace(/\D/g, "");

/** A reply counts when the person writes back within 7 days of the message, as in the Telegram reports. */
const REPLY_WINDOW = 7 * 86_400_000;
const NOT_SENT = ["failed", "invalid", "duplicate", "undelivered"];
/** WhatsApp gives the time of a reply in whole seconds, so compare with those */
const sentSecond = (m: any) => Math.floor(new Date(m.createdAt).getTime() / 1000) * 1000;

function isValidReply(msg: any): boolean {
  const text = (msg.text || "").trim();
  if (msg.messageType && ["image", "video", "audio", "document", "sticker", "location", "contacts", "interactive", "button"].includes(msg.messageType)) return true;
  if (!text) return false;
  if (/^\[.*\]$/.test(text)) return false; // Filter old junk like "[button]"
  return true;
}

export async function getSheetCampaignReportData(campaignId: string) {
  const campaign = await SheetCampaign.findById(campaignId);
  if (!campaign) return null;

  const sheetConfig = await SheetSyncConfig.findById(campaign.sheetConfigId);
  const sheetUrl = sheetConfig ? sheetConfig.sheetUrl : null;
  const additionalFields = sheetConfig ? sheetConfig.additionalFields : [];

  // 1. Fetch all OUTBOUND messages from SheetMessage
  const outboundMessages = await SheetMessage.find({
    userId: campaign.userId,
    campaignId: campaignId,
    direction: "out",
    isSheetCampaign: true
  }).sort({ createdAt: -1 }).lean();

  if (outboundMessages.length === 0) {
    return { 
      campaign: { ...campaign.toObject(), sheetUrl, additionalFields, reportSpreadsheetUrl: campaign.reportSpreadsheetUrl }, 
      messages: [] 
    };
  }

  // 2. The numbers of the campaign, by their last 10 digits (old ones were saved without the country code)
  const campaignPhones = new Set(outboundMessages.map((d: any) => normalizePhone(d.phone).slice(-10)).filter((p: string) => p.length >= 7));
  const code = normalizePhone(sheetConfig?.countryCode || "91");
  const phones = [...new Set(outboundMessages.flatMap((d: any) => { const p = normalizePhone(d.phone); return [p, `+${p}`, code + p.slice(-10)]; }))];

  // 3. What these people wrote, from the first message until 7 days after the last one (newest message is first in the list)
  const from = new Date(sentSecond(outboundMessages[outboundMessages.length - 1]));
  const until = new Date(sentSecond(outboundMessages[0]) + REPLY_WINDOW);
  const inboundMessages: any[] = [];
  for (let i = 0; i < phones.length; i += 1000)
    inboundMessages.push(...(await Message.find({ userId: campaign.userId, direction: "in", phone: { $in: phones.slice(i, i + 1000) }, createdAt: { $gte: from, $lte: until } })
      .select("phone text messageType createdAt").sort({ createdAt: 1 }).lean()));

  // 4. Group replies by phone
  const repliesMap: Record<string, { text: string; at: Date }[]> = {};
  for (const msg of inboundMessages) {
    const msgPhoneLast10 = normalizePhone(msg.phone).slice(-10);
    if (msgPhoneLast10 && campaignPhones.has(msgPhoneLast10)) {
      if (!isValidReply(msg)) continue;
      if (!repliesMap[msgPhoneLast10]) repliesMap[msgPhoneLast10] = [];
      let displayText = (msg.text || "").trim();
      if (!displayText && msg.messageType && msg.messageType !== "text") displayText = `[${msg.messageType}]`;
      repliesMap[msgPhoneLast10].push({ text: displayText, at: msg.createdAt });
    }
  }

  // 5. Fetch webhook status updates (read, delivered) from Message collection
  const wamids = outboundMessages.map(m => m.whatsappMessageId).filter(Boolean);
  let webhookUpdates: any[] = [];
  try {
    webhookUpdates = await Message.find({ 
      userId: campaign.userId, 
      whatsappMessageId: { $in: wamids }, 
      direction: "out" 
    }).lean();
  } catch (e) {}

  const statusMap = new Map<string, string>();
  webhookUpdates.forEach((msg: any) => {
    if (msg.whatsappMessageId && msg.status) {
      const current = statusMap.get(msg.whatsappMessageId);
      const priority: any = ["sent", "delivered", "read"];
      if (!current || priority.indexOf(msg.status) > priority.indexOf(current)) {
        statusMap.set(msg.whatsappMessageId, msg.status);
      }
    }
  });

  // 6. Combine outbound messages with their aggregated replies and statuses
  const combinedMessages = outboundMessages.map(outMsg => {
    const p10 = normalizePhone(outMsg.phone).slice(-10);
    let finalStatus = outMsg.status;
    
    if (outMsg.whatsappMessageId && statusMap.has(outMsg.whatsappMessageId)) {
      finalStatus = statusMap.get(outMsg.whatsappMessageId);
    }
    
    // Only what came within 7 days after this message, and only when it was really sent
    const sent = sentSecond(outMsg);
    const answers = NOT_SENT.includes(finalStatus) ? [] : (repliesMap[p10] || []).filter((r) => { const at = new Date(r.at).getTime(); return at >= sent && at <= sent + REPLY_WINDOW; }).slice(0, 5);
    const replies = answers.map((r) => r.text);
    const isReplied = replies.length > 0;
    if (isReplied) finalStatus = "replied";

    return {
      _id: outMsg._id,
      phone: outMsg.phone,
      name: outMsg.name || "",
      status: finalStatus,
      createdAt: outMsg.createdAt,
      replies: replies,
      replyTimes: answers.map((r) => r.at),
      isReplied: isReplied,
      additionalData: outMsg.additionalData || [],
    };
  });

  // 7. Sort by priority: Replied > Read > Delivered > Sent > Failed > Invalid > Duplicate
  const statusOrder = (status: string) => {
    const order: any = { "replied": 1, "read": 2, "delivered": 3, "sent": 4, "failed": 5, "invalid": 6, "duplicate": 7 };
    return order[status] || 99;
  };

  combinedMessages.sort((a, b) => {
    const orderA = statusOrder(a.status);
    const orderB = statusOrder(b.status);
    if (orderA !== orderB) return orderA - orderB;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return { 
    campaign: { ...campaign.toObject(), sheetUrl, additionalFields, reportSpreadsheetUrl: campaign.reportSpreadsheetUrl }, 
    messages: combinedMessages 
  };
}
