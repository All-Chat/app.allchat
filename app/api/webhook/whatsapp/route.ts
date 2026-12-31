/* eslint-disable @typescript-eslint/no-explicit-any */

import { takePaymentNews } from "@/lib/payment-requests";
import { saveCardTap, takeCard } from "@/lib/card-taps";
import { keepSoon } from "@/lib/chat-file-store";
import { isClientVerifyToken } from "@/lib/meta-app";
import { getNextAutoAssignedUser } from "@/lib/autoAssignment";
import { NextRequest, NextResponse, after } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { cartOwner, numberOwners, ownersInTurn, type NumberOwner } from "@/lib/number-owners";
import User from "@/models/User";
import Message from "@/models/Message";
import LeadType from "@/models/LeadType";
import Workflow from "@/models/Workflow";
import Session from "@/models/Session";
import Form from "@/models/Form";
import FormResponse from "@/models/FormResponse";
import Campaign from "@/models/Campaign";
import CampaignReport from "@/models/CampaignReport";
import SheetCampaign from "@/models/SheetCampaign";
import SheetMessage from "@/models/SheetMessage";
import Agent from "@/models/Agent";
import ChatSetting from "@/models/ChatSetting";
import { captureAdReferral } from "@/lib/ad-referrals";
import { agentReply, aiReady } from "@/lib/ai";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { whatsAppVoiceText } from "@/lib/voice-notes";
import { HEALTH_FIELDS } from "@/lib/number-health";
import { chargeNormalMessage } from "@/lib/normal-messages";
import { noteUnread } from "@/lib/chat-state";
import { handleRatingReply } from "@/lib/chat-rating";
import { handleQuoteReply } from "@/lib/quotes";
import { handleCallWebhook } from "@/lib/calls";
import { handleFormReply, sendWhatsAppForm } from "@/lib/whatsapp-forms";
import { sendAway } from "@/lib/away";
import { shareChat } from "@/lib/assign";
import { pushChat } from "@/lib/push";
import { handleTicketAnswer, type GoOn } from "@/lib/ticket-step";
import { handleStopWord } from "@/lib/stop-words";
import { handlePointsWord } from "@/lib/loyalty";
import { parseMessage } from "@/lib/wa-message";
import { AI_QUIET_MS, changeMessage, takePhoneApp } from "@/lib/phone-app";
import { handOver } from "@/lib/work/hand-over";
import {
  startAppointmentBooking,
  handleAppointmentReply,
  type BookingCtx,
} from "@/lib/appointments";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import { Job, Cache } from "@/lib/queue";
import { describeOrder, saveWhatsAppOrder, onOrderReceived, handleCheckoutReply } from "@/lib/orders";
import { emitEvent } from "@/lib/integrations/server";
import { storeDeliveryUpdates } from "@/lib/delivery-updates";
import { handleCodReply, COD_PREFIX } from "@/lib/stores/service";
import { findButton } from "@/lib/workflow-logic";
import { isActionStep, runActionStep, exitTargets } from "@/lib/workflow-actions";

export const runtime = "nodejs";

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || "watiX_webhook_verify_2024";
const formTimers = new Map<string, NodeJS.Timeout>();

// ---------------------------------------------------------------------------
// TRANSACTION MODEL
// ---------------------------------------------------------------------------
const TransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  type: String,
  amount: Number,
  description: String,
  status: String,
  createdAt: { type: Date, default: Date.now },
  metadata: Object,
});

const Transaction =
  mongoose.models.Transaction ||
  mongoose.model("Transaction", TransactionSchema);

function normalizePhone(val: any): string {
  return String(val || "").replace(/\D/g, "").slice(-10);
}

async function upsertSession(phone: string, userId: string, updateData: any) {
  let session = await Session.findOne({ phone, userId });

  if (session) {
    await Session.updateOne({ _id: session._id }, { $set: updateData });
    return await Session.findById(session._id);
  }

  session = await Session.findOne({ phone });

  if (session) {
    await Session.updateOne(
      { _id: session._id },
      { $set: { userId, ...updateData } }
    );
    return await Session.findById(session._id);
  }

  return await Session.create({ phone, userId, ...updateData });
}

// ===========================================================================
// CHARGE OUTGOING MESSAGE — WITH FREE QUOTA SUPPORT
// ===========================================================================
const chargeOutgoingMessage = chargeNormalMessage;

// ===========================================================================
// OUTGOING MESSAGE PAYLOAD BUILDER
// ===========================================================================
function buildOutgoingMessagePayload(step: any) {
  let text = step.message || "";
  let messageType = "text";
  let mediaUrl: string | null = null;
  let buttons: any[] = [];

  if (step.stepType === "call_action" && step.phoneNumber) {
    text = step.message || step.phoneNumber;
    buttons = [
      {
        type: "phone_number",
        text: step.urlLabel || "Call",
        phone_number: step.phoneNumber,
      },
    ];
    return { text, messageType, mediaUrl, buttons };
  }

  if (step.stepType === "url_action" && step.url) {
    let url = step.url.trim();
    if (!url.startsWith("http")) url = "https://" + url;

    text = step.message || step.url;

    buttons = [
      {
        type: "url",
        text: step.urlLabel || "Open",
        url,
      },
    ];

    return { text, messageType, mediaUrl, buttons };
  }

  if (
    step.mediaUrl &&
    ["image", "video", "document"].includes(step.mediaType)
  ) {
    messageType = step.mediaType;
    mediaUrl = step.mediaUrl;
  }

  if (step.buttons?.length > 0) {
    const valid = step.buttons.filter((b: any) => b.label?.trim());

    if (valid.length > 0) {
      buttons = valid.map((b: any) => ({
        type: "quick_reply",
        text: b.label,
      }));
    }
  }

  return { text, messageType, mediaUrl, buttons };
}

async function saveOutgoingWorkflowMessage(
  userId: string,
  customerNumber: string,
  phoneNumberId: string,
  step: any
) {
  const { text, messageType, mediaUrl, buttons } =
    buildOutgoingMessagePayload(step);

  await Message.create({
    userId,
    phone: customerNumber,
    text,
    direction: "out",
    messageType,
    mediaUrl,
    templateButtons:
      buttons.length > 0 ? JSON.stringify(buttons) : undefined,
    status: "sent",
    whatsappPhoneNumberId: phoneNumberId,
    senderNumber: phoneNumberId,
  });

  await chargeOutgoingMessage(
    userId,
    customerNumber,
    "Workflow/Automated Message Charge"
  );
}

const clearWorkflowTimer = async (phone: string) => {
  try {
    await Job.deleteMany({
      queue: "workflow-inactivity",
      status: "pending",
      "data.phone": phone,
    });
  } catch (err) {}
};

const startWorkflowInactivityTimer = async (
  phone: string,
  userId: string,
  workflowId: string,
  accessToken: string,
  phoneNumberId: string,
  baseUrl: string
) => {
  try {
    await clearWorkflowTimer(phone);

    const wf = await Workflow.findById(workflowId);
    if (!wf || !wf.steps) return;

    const inactivityNode = Object.values(wf.steps).find(
      (s: any) => s.stepType === "inactivity_node"
    ) as any;

    if (!inactivityNode) return;

    await Job.create({
      queue: "workflow-inactivity",
      name: "send-inactivity-message",
      data: {
        phone,
        userId,
        workflowId,
        accessToken,
        phoneNumberId,
        baseUrl,
        message: inactivityNode.message || "Are you still there?",
        delaySeconds: inactivityNode.delaySeconds || 30,
        repeatCount: inactivityNode.repeatCount || 1,
        sentCount: 0,
      },
      status: "pending",
      createdAt: new Date(),
    });
  } catch (err) {}
};

const startFormInactivityTimer = (
  phone: string,
  userId: string,
  formId: string,
  fieldIndex: number,
  field: any,
  form: any,
  accessToken: string,
  phoneNumberId: string,
  baseUrl: string
) => {
  if (formTimers.has(phone)) {
    clearInterval(formTimers.get(phone) as NodeJS.Timeout);
    formTimers.delete(phone);
  }

  if (field.delaySeconds > 0 && field.repeatCount > 0 && field.delayMessage) {
    let remindersSent = 0;

    const intervalId = setInterval(async () => {
      try {
        await connectDB();

        const checkSession = await Session.findOne({ phone, userId });

        if (
          !checkSession ||
          !checkSession.formId ||
          checkSession.formFieldIndex !== fieldIndex
        ) {
          clearInterval(intervalId);
          formTimers.delete(phone);
          return;
        }

        if (remindersSent < field.repeatCount) {
          await sendWorkflowWhatsAppMessage(
            accessToken,
            phoneNumberId,
            phone,
            { message: field.delayMessage, stepType: "text" },
            baseUrl
          );

          await chargeOutgoingMessage(
            userId,
            phone,
            "Form Inactivity Message Charge"
          );

          remindersSent++;
        } else {
          clearInterval(intervalId);
          formTimers.delete(phone);

          await sendWorkflowWhatsAppMessage(
            accessToken,
            phoneNumberId,
            phone,
            {
              message: form.abandonmentMessage || "It seems you are busy.",
              stepType: "message",
              buttons: [
                {
                  id: `restart_form_${formId}`,
                  label: "🔄 Restart Form",
                  nextStepId: null,
                },
              ],
            },
            baseUrl
          );

          await chargeOutgoingMessage(
            userId,
            phone,
            "Form Abandonment Message Charge"
          );

          checkSession.formId = null;
          checkSession.formFieldIndex = 0;
          await checkSession.save();

          await FormResponse.updateOne(
            { formId, phone, status: "incomplete" },
            { $set: { status: "abandoned" } }
          );
        }
      } catch (err) {
        clearInterval(intervalId);
        formTimers.delete(phone);
      }
    }, field.delaySeconds * 1000);

    formTimers.set(phone, intervalId);
  }
};

// ===========================================================================
// WEBHOOK VERIFICATION (GET)
// ===========================================================================
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  if (
    searchParams.get("hub.mode") === "subscribe" &&
    (searchParams.get("hub.verify_token") === VERIFY_TOKEN || isClientVerifyToken(searchParams.get("hub.verify_token")))
  ) {
    return new NextResponse(searchParams.get("hub.challenge") || "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

// ===========================================================================
// MESSAGE PARSING HELPERS
// ===========================================================================
function extractButtonPayload(msg: any): string | null {
  if (msg.type === "interactive") {
    return (
      msg.interactive?.button_reply?.id ||
      msg.interactive?.list_reply?.id ||
      null
    );
  }

  if (msg.type === "button") {
    return msg.button?.payload || msg.button?.text || null;
  }

  return null;
}

async function processAndSaveMessage(msg: any, num: any) {
  const exists = await Message.findOne({
    whatsappMessageId: msg.id,
    // Every dashboard with this number keeps its own copy
    userId: num.userId,
  }).lean();

  if (exists) return null;

  const { text, messageType, mediaId } = parseMessage(msg);

  await Message.create({
    userId: num.userId,
    phone: msg.from,
    text,
    direction: "in",
    messageType,
    mediaUrl: mediaId,
    whatsappMessageId: msg.id,
    status: "delivered",
    whatsappPhoneNumberId: num.phoneNumberId,
    senderNumber: msg.from,
    ...(msg.context?.id ? { replyToId: String(msg.context.id) } : {}),
    createdAt: msg.timestamp
      ? new Date(parseInt(msg.timestamp) * 1000)
      : new Date(),
  });
  keepSoon(mediaId, num.accessToken);

  return { text, messageType };
}

// ===========================================================================
// AUTOMATIC LEAD CAPTURE FROM WHATSAPP REPLIES
// ===========================================================================

function normalizeLeadPhone(phone: any): string {
  return String(phone || "").replace(/\D/g, "");
}

function normalizeKeywordMatchMode(
  mode: any
): "exact" | "include" {
  return String(mode || "").toLowerCase() === "include"
    ? "include"
    : "exact";
}

/**
 * EXACT MATCH:
 * The complete incoming message must equal the keyword.
 *
 * INCLUDE MATCH:
 * The keyword can appear anywhere in the incoming message.
 *
 * Both modes are case-insensitive.
 */
function keywordMatches(
  message: string,
  keyword: string,
  mode: "exact" | "include" = "exact"
): boolean {
  const cleanMessage = String(message || "").trim().toLowerCase();
  const cleanKeyword = String(keyword || "").trim().toLowerCase();

  if (!cleanMessage || !cleanKeyword) return false;

  if (mode === "exact") {
    return cleanMessage === cleanKeyword;
  }

  // Include means substring matching, not whole-word matching.
  // This intentionally matches phrases such as "not interested".
  return cleanMessage.includes(cleanKeyword);
}

async function captureLeadFromReply(
  msg: any,
  num: any,
  contactName: string = ""
) {
  try {
    if (!["text", "button", "interactive"].includes(msg.type)) return;

    const { text } = parseMessage(msg);
    if (!text || !text.trim()) return;

    await connectDB();

    const customerPhone = String(msg.from || "").trim();
    const normalizedPhone = normalizeLeadPhone(customerPhone);

    if (!normalizedPhone) return;

    // Resolve the WhatsApp number owner.
    const numberOwnerId = num.userId;

    if (
      !numberOwnerId ||
      !mongoose.Types.ObjectId.isValid(String(numberOwnerId))
    ) {
      console.error(
        "[AUTO LEAD] Invalid WhatsApp number owner:",
        numberOwnerId
      );
      return;
    }

    const numberOwner: any = await User.findById(numberOwnerId).lean();

    if (!numberOwner) {
      console.error("[AUTO LEAD] WhatsApp number owner not found.");
      return;
    }

    // Resolve the campaign associated with this reply.
 
    // Resolve the campaign associated with this reply.
    let replyCampaignName = "";

    try {
      const contextMessageId = String(msg.context?.id || "").trim();

      if (contextMessageId) {
        // STEP 1: Check Sheet Sync Campaign messages first.
        const sheetMessage: any = await SheetMessage.findOne({
          userId: numberOwnerId,
          whatsappMessageId: contextMessageId,
          direction: "out",
          isSheetCampaign: true,
        }).lean();

        if (sheetMessage?.campaignId) {
          const sheetCampaign: any = await SheetCampaign.findOne({
            _id: sheetMessage.campaignId,
            userId: numberOwnerId,
          })
            .select("name")
            .lean();

          if (sheetCampaign?.name) {
            replyCampaignName = String(sheetCampaign.name).trim();
          }
        }

        // STEP 2: If not a Sheet Sync message, check normal campaigns.
        if (!replyCampaignName) {
          const campaignReport: any = await CampaignReport.findOne({
            userId: numberOwnerId,
            sentWamid: contextMessageId,
          }).lean();

          if (campaignReport?.campaignId) {
            const campaign: any = await Campaign.findById(
              campaignReport.campaignId
            )
              .select("name")
              .lean();

            replyCampaignName = String(campaign?.name || "").trim();
          }
        }
      }

      console.log(
        "[AUTO LEAD] Resolved campaign:",
        replyCampaignName || "No exact campaign match"
      );
    } catch (campaignLookupError) {
      console.error(
        "[AUTO LEAD] Could not resolve campaign name:",
        campaignLookupError
      );
    }


    // Resolve the actual tenant.
    const tenantId = numberOwner.isTenant
      ? String(numberOwner.tenantId || numberOwner._id)
      : String(
          numberOwner.parentTenantId ||
            numberOwner.tenantId ||
            numberOwner._id
        );

    // Get this owner's Lead Types.
    const leadTypes = await LeadType.find({
      userId: numberOwner._id,
    }).sort({ createdAt: 1 });

    if (!leadTypes.length) {
      console.log("[AUTO LEAD] No Lead Types found for WhatsApp owner.");
      return;
    }

    // Find matching Lead Type using its saved matching mode.
    const matchingLeadTypes: any[] = [];

    for (const leadType of leadTypes) {
      const matchMode = normalizeKeywordMatchMode(
        leadType.keywordMatchMode
      );

      for (const keyword of leadType.keywords || []) {
        const cleanKeyword = String(keyword || "").trim();

        if (!cleanKeyword) continue;

        if (
          keywordMatches(
            String(text),
            cleanKeyword,
            matchMode
          )
        ) {
          matchingLeadTypes.push({
            leadType,
            keyword: cleanKeyword,
            matchMode,
          });
        }
      }
    }

    if (!matchingLeadTypes.length) return;

    // Prefer the longest matching keyword.
    matchingLeadTypes.sort(
      (a, b) => b.keyword.length - a.keyword.length
    );

    const matchedLeadType = matchingLeadTypes[0].leadType;

    const finalName =
      String(contactName || "").trim() || customerPhone;

    // Prevent duplicate contacts across the owner's Lead Types.
    for (const leadType of leadTypes) {
      const existingContact = (leadType.contacts || []).find(
        (contact: any) =>
          normalizeLeadPhone(contact.phone) === normalizedPhone
      );

      if (existingContact) {
        if (
          String(leadType._id) === String(matchedLeadType._id) &&
          contactName?.trim()
        ) {
          existingContact.name = contactName.trim();
          await leadType.save();
        }

        console.log(
          `[AUTO LEAD] ${customerPhone} already exists. No duplicate created.`
        );
        return;
      }
    }

    // AUTO ASSIGNMENT
    let assignedTo: any = null;

    if (numberOwner.isTenant && tenantId) {
      try {
        const nextUserId = await getNextAutoAssignedUser(tenantId);

        if (nextUserId) {
          const assignedUser: any = await User.findOne({
            _id: nextUserId,
            parentTenantId: tenantId,
            isTenant: false,
            accountStatus: "active",
          })
            .select("_id name")
            .lean();

          if (assignedUser) {
            assignedTo = assignedUser._id;
          }
        }
      } catch (assignmentError) {
        console.error(
          "[AUTO LEAD] Auto assignment failed:",
          assignmentError
        );
      }
    } else if (!numberOwner.isTenant) {
      assignedTo = numberOwner._id;
    }

    // SAVE CONTACT WITH CAMPAIGN NAME IN NOTES.
    if (!Array.isArray(matchedLeadType.contacts)) {
      matchedLeadType.contacts = [];
    }

    const campaignNote = replyCampaignName
      ? `Campaign: ${replyCampaignName}\n`
      : "";

matchedLeadType.contacts.push({
  name: finalName,
  phone: customerPhone,
  campaignName: replyCampaignName || "",
  notes: `${campaignNote}Automatically captured from WhatsApp reply: "${text}"`,
  source: "WhatsApp",
  customSource: "",
  assignedTo: assignedTo,
} as any);

    await matchedLeadType.save();

    console.log(
      `[AUTO LEAD] Added ${customerPhone} to Lead Type "${matchedLeadType.name}" using ${matchingLeadTypes[0].matchMode.toUpperCase()} matching. Campaign: ${replyCampaignName || "Not identified"}`
    );
  } catch (error) {
    // Lead capture must never interrupt existing webhook processing.
    console.error(
      "[AUTO LEAD] Failed to capture lead:",
      error
    );
  }
}


// ===========================================================================
// MEDIA UPLOAD HELPER
// ===========================================================================
async function uploadMediaToMetaFromUrl(
  phoneNumberId: string,
  accessToken: string,
  mediaUrl: string
): Promise<string | null> {
  try {
    if (/^\d+$/.test(mediaUrl)) return mediaUrl;

    let blob: Blob | null = null;
    let filename = "media";

    if (
      mediaUrl.startsWith("/uploads/") ||
      mediaUrl.startsWith("/public/")
    ) {
      const p = path.join(process.cwd(), "public", mediaUrl);

      if (fs.existsSync(p)) {
        blob = new Blob([fs.readFileSync(p)]);
        filename = `media${path.extname(p).toLowerCase()}`;
      }
    } else if (mediaUrl.startsWith("http")) {
      const res = await fetch(mediaUrl);

      if (res.ok) {
        blob = await res.blob();
        filename = `media${path.extname(new URL(mediaUrl).pathname).toLowerCase() || ".bin"}`;
      }
    }

    if (!blob) return null;

    const formData = new FormData();
    formData.append("file", blob, filename);
    formData.append("messaging_product", "whatsapp");

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/media`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      }
    );

    return (await res.json()).id || null;
  } catch {
    return null;
  }
}

// ===========================================================================
// WORKFLOW EXECUTION
// ===========================================================================
/** The ticket is made: the workflow goes on after that step. */
async function goOnWith(next: GoOn, num: any, phone: string, baseUrl: string) {
  for (const id of next.targets) await processWorkflowStep(id, next.workflow.steps, next.workflow, num.accessToken, num.phoneNumberId, phone, num.userId.toString(), num.tenantId, baseUrl);
}

async function executeWorkflowsForMessage(
  msg: any,
  num: any,
  baseUrl: string
): Promise<boolean> {
  try {
    // Someone in the middle of the questions for a ticket; a photo is an answer too
    const ticket = await handleTicketAnswer(msg, num);
    if (typeof ticket === "object") await goOnWith(ticket, num, msg.from, baseUrl);
    if (ticket) return true;

    if (!["text", "button", "interactive"].includes(msg.type)) return false;

    const incomingText = parseMessage(msg).text;
    const buttonPayload = extractButtonPayload(msg);

    if (!incomingText && !buttonPayload) return false;

    // Confirm / Cancel on a Shopify / WooCommerce COD message (lib/stores).
    if (String(buttonPayload || "").startsWith(COD_PREFIX)) {
      await handleCodReply(String(num.userId), msg.from, String(buttonPayload)).catch((e) => console.error("[Stores] COD reply:", e?.message));
      return true;
    }

    await clearWorkflowTimer(msg.from);

    const activeSession = await Session.findOne({
      phone: msg.from,
      userId: num.userId,
    });

    // -------------------- Form continuation --------------------
    if (
      activeSession &&
      activeSession.formId &&
      !(buttonPayload && buttonPayload.startsWith("restart_form_"))
    ) {
      const form = await Form.findById(activeSession.formId);

      if (!form) {
        await Session.deleteOne({ _id: activeSession._id });
        return true;
      }

      const fieldIndex = activeSession.formFieldIndex;
      const currentField = form.fields[fieldIndex];

      if (!currentField) {
        await Session.deleteOne({ _id: activeSession._id });
        return true;
      }

      if (currentField.required && !incomingText.trim()) {
        await sendWorkflowWhatsAppMessage(
          num.accessToken,
          num.phoneNumberId,
          msg.from,
          { message: "⚠️ Required.", stepType: "text" },
          baseUrl
        );

        await chargeOutgoingMessage(
          num.userId.toString(),
          msg.from,
          "Form Validation Message Charge"
        );

        return true;
      }

      await FormResponse.updateOne(
        {
          formId: form._id,
          phone: msg.from,
          status: "incomplete",
        },
        {
          $set: {
            [`data.${currentField.label}`]: incomingText,
          },
        }
      );

      const nextFieldIndex = fieldIndex + 1;

      if (nextFieldIndex < form.fields.length) {
        activeSession.formFieldIndex = nextFieldIndex;
        await activeSession.save();

        await sendWorkflowWhatsAppMessage(
          num.accessToken,
          num.phoneNumberId,
          msg.from,
          {
            message: form.fields[nextFieldIndex].label,
            stepType: "text",
          },
          baseUrl
        );

        await chargeOutgoingMessage(
          num.userId.toString(),
          msg.from,
          "Form Message Charge"
        );

        startFormInactivityTimer(
          msg.from,
          num.userId.toString(),
          form._id.toString(),
          nextFieldIndex,
          form.fields[nextFieldIndex],
          form,
          num.accessToken,
          num.phoneNumberId,
          baseUrl
        );
      } else {
        await FormResponse.updateOne(
          {
            formId: form._id,
            phone: msg.from,
            status: "incomplete",
          },
          { $set: { status: "complete" } }
        );

        await sendWorkflowWhatsAppMessage(
          num.accessToken,
          num.phoneNumberId,
          msg.from,
          {
            message: form.completionMessage || "✅ Thank you!",
            stepType: "text",
          },
          baseUrl
        );

        await chargeOutgoingMessage(
          num.userId.toString(),
          msg.from,
          "Form Completion Message Charge"
        );

        await Session.deleteOne({ _id: activeSession._id });
      }

      return true;
    }

    // -------------------- Appointment booking continuation --------------------
    if (activeSession?.appointment?.stage || String(buttonPayload || "").startsWith("appt_mgr_")) {
      const handledByBooking = await handleAppointmentReply(
        buildBookingCtx(num, msg.from, baseUrl),
        activeSession,
        msg
      );
      if (handledByBooking) return true;
    }

    // -------------------- Find matching workflows --------------------
    let workflows = await Workflow.find({
      userId: num.userId,
      wabaPhoneNumberId: num.phoneNumberId,
      active: true,
    });

    if (workflows.length === 0) {
      const legacy = await Workflow.find({
        userId: num.userId,
        $or: [
          { wabaPhoneNumberId: null },
          { wabaPhoneNumberId: { $exists: false } },
          { wabaPhoneNumberId: "" },
        ],
        active: true,
      });

      if (legacy.length > 0) {
        workflows = legacy;

        await Workflow.updateMany(
          {
            userId: num.userId,
            $or: [
              { wabaPhoneNumberId: null },
              { wabaPhoneNumberId: { $exists: false } },
              { wabaPhoneNumberId: "" },
            ],
            active: true,
          },
          { $set: { wabaPhoneNumberId: num.phoneNumberId } }
        );
      }
    }

    if (workflows.length === 0) return false;

    let matchedWorkflow: any = null;
    let matchedByButton = false;
    let buttonStepId = "";

    // -------------------- Restart form button --------------------
    if (buttonPayload) {
      if (buttonPayload.startsWith("restart_form_")) {
        const formId = buttonPayload.replace("restart_form_", "");
        const formData = await Form.findById(formId);

        if (formData && formData.fields.length > 0) {
          await upsertSession(
            msg.from,
            num.userId.toString(),
            {
              formId: formData._id,
              formFieldIndex: 0,
              updatedAt: new Date(),
            }
          );

          await sendWorkflowWhatsAppMessage(
            num.accessToken,
            num.phoneNumberId,
            msg.from,
            {
              message: `*${formData.name}*\n\n${formData.fields[0].label}`,
              stepType: "text",
            },
            baseUrl
          );

          await chargeOutgoingMessage(
            num.userId.toString(),
            msg.from,
            "Form Restart Message Charge"
          );

          startFormInactivityTimer(
            msg.from,
            num.userId.toString(),
            formData._id.toString(),
            0,
            formData.fields[0],
            formData,
            num.accessToken,
            num.phoneNumberId,
            baseUrl
          );

          return true;
        }
      }

      // The button itself first, then one with the same words (old messages have no button id)
      const tapped = findButton(workflows, buttonPayload, incomingText);
      if (tapped) {
        const { wf, btn } = tapped;
        if (btn.applyTagId) await applyTagToContact(msg.from, btn.applyTagId, num.userId.toString());
        if (btn.optInNodeId) await addOptOutNumber(msg.from, num.userId.toString(), num.tenantId);
        if (btn.nextStepId) {
          matchedWorkflow = wf;
          matchedByButton = true;
          buttonStepId = btn.nextStepId;
        } else return true;
      }
    }

    // -------------------- Trigger keyword match --------------------
    if (!matchedWorkflow) {
      for (const wf of workflows) {
        const isMatch = wf.triggers.some((t: any) => {
          const k = (t.keyword || "").trim();
          const m = (t.matchMode || "contains").toLowerCase();

          if (m === "exists" || k === "*" || k === "") return true;

          if (m === "exact") return incomingText.trim() === k;

          return incomingText.toLowerCase().trim().includes(k.toLowerCase());
        });

        if (isMatch) {
          matchedWorkflow = wf;
          break;
        }
      }
    }

    if (!matchedWorkflow) {
      console.log(
        `[Workflow Check] No workflow matched. Passing to AI...`
      );
      return false;
    }

    const steps = matchedWorkflow.steps;
    let currentStepId = matchedWorkflow.rootStepId;

    if (matchedByButton) currentStepId = buttonStepId;

    if (!currentStepId || !steps[currentStepId]) return true;

    const rootStep = steps[currentStepId];

    if (rootStep.stepType === "opt_in_node") {
      await addOptOutNumber(
        msg.from,
        num.userId.toString(),
        num.tenantId
      );
      return true;
    } else if (rootStep.stepType === "tag_node") {
      if (rootStep.selectedTag) {
        await applyTagToContact(
          msg.from,
          rootStep.selectedTag,
          num.userId.toString()
        );
      }
      return true;
    }

    if (
      rootStep?.triggerActions &&
      rootStep.triggerActions.length > 0
    ) {
      for (const action of rootStep.triggerActions) {
        if (action.type === "opt_in_node") {
          await addOptOutNumber(
            msg.from,
            num.userId.toString(),
            num.tenantId
          );
        } else if (action.type === "tag_node") {
          const tagStep = steps[action.stepId];

          if (tagStep?.selectedTag) {
            await applyTagToContact(
              msg.from,
              tagStep.selectedTag,
              num.userId.toString()
            );
          }
        }
      }
    }

    await processWorkflowStep(
      currentStepId,
      steps,
      matchedWorkflow,
      num.accessToken,
      num.phoneNumberId,
      msg.from,
      num.userId.toString(),
      num.tenantId,
      baseUrl
    );

    return true;
  } catch (err) {
    console.error("❌ [WORKFLOW] Error:", err);
    return false;
  }
}

// ===========================================================================
// AI AGENT HANDLER
// ===========================================================================
/** "Pause AI" in Live Chat, or someone just answered on the phone: a person is handling this chat. */
async function isAiPaused(phoneNumberId: string, from: unknown) {
  return !!(await ChatSetting.exists({
    phoneNumberId,
    phone: String(from || "").replace(/\D/g, ""),
    $or: [{ aiPaused: true }, { phoneReplyAt: { $gt: new Date(Date.now() - AI_QUIET_MS) } }],
  }));
}

async function handleAIAgentMessage(
  msg: any,
  num: any,
  baseUrl: string
) {
  try {
    console.log(
      `[AI Agent] Webhook passed to AI. Looking for active agent for userId: ${num.userId}`
    );

    const agent = await Agent.findOne({
      userId: num.userId,
      active: true,
      "channels.whatsapp": { $ne: false },
    });

    if (!agent) {
      console.log("[AI Agent] No active agent found for this user. Aborting.");
      return;
    }

    console.log(`[AI Agent] Found active agent: ${agent.name}`);

    if (await isAiPaused(num.phoneNumberId, msg.from)) {
      console.log("[AI Agent] Paused for this chat. Not replying.");
      return;
    }

    if (!(await checkLimit(String(num.userId), "aiReplies")).allowed) {
      console.log("[AI Agent] Limit of AI replies reached. Not replying.");
      return;
    }

    let { text } = parseMessage(msg);

    // A voice note: written down first, so the team can read it in the chat too
    const voice = msg.type === "audio" && !!agent.voiceNotes && !!msg.audio?.id;
    if (voice) {
      text = await whatsAppVoiceText(String(num.userId), msg.audio.id, num.accessToken);
      if (text) await Message.updateMany({ whatsappMessageId: msg.id, direction: "in" }, { $set: { text: `🎤 ${text}` } });
    }

    if (!voice && (!text || !text.trim())) {
      console.log("[AI Agent] Message has no text. Aborting.");
      return;
    }

    console.log(`[AI Agent] Processing message: "${text}"`);

    let aiResponse = null;

    try {
      if (text) aiResponse = await agentReply(num.userId, agent.toObject(), text);
    } catch (aiErr: any) {
      if (aiErr?.status === 402) return; // the tokens finished just now
      console.error(
        "❌ [AI Agent] Error fetching AI response:",
        aiErr
      );
    }

    let finalReply = "";

    if (aiResponse) {
      console.log(
        "[AI Agent] Match found in details. Replying with matched info."
      );
      finalReply = aiResponse;
    } else {
      console.log("[AI Agent] No match found. Using fallback message.");
      finalReply = agent.fallbackMessage;
    }

    if (!finalReply || finalReply.trim() === "") {
      console.log("[AI Agent] Fallback message is empty. Aborting send.");
      return;
    }

    // It may have been paused while the AI was writing.
    if (await isAiPaused(num.phoneNumberId, msg.from)) return;

    console.log(`[AI Agent] Sending reply to ${msg.from}...`);

    await sendWorkflowWhatsAppMessage(
      num.accessToken,
      num.phoneNumberId,
      msg.from,
      { message: finalReply, stepType: "text" },
      baseUrl
    );

    await Message.create({
      userId: num.userId,
      phone: msg.from,
      text: finalReply,
      direction: "out",
      messageType: "text",
      status: "sent",
      whatsappPhoneNumberId: num.phoneNumberId,
      senderNumber: num.phoneNumberId,
    });

    await chargeOutgoingMessage(
      num.userId.toString(),
      msg.from,
      "AI Agent Message Charge"
    );

    incrementUsage(String(num.userId), "aiReplies").catch(() => {});
    console.log("[AI Agent] Reply sent successfully!");
  } catch (err) {
    console.error("❌ [AI Agent] Fatal Error in handler:", err);
  }
}

// ===========================================================================
// APPOINTMENT BOOKING CONTEXT (lib/appointments.ts)
// ===========================================================================
function buildBookingCtx(num: any, customerNumber: string, baseUrl: string): BookingCtx {
  const userId = num.userId.toString();
  return {
    userId,
    tenantId: num.tenantId || null,
    accessToken: num.accessToken,
    phoneNumberId: num.phoneNumberId,
    customerPhone: customerNumber,
    onCharge: async (description) => { await chargeOutgoingMessage(userId, customerNumber, description); },
    continueWith: async (nextStepId) => {
      const session: any = await Session.findOne({ phone: customerNumber }).lean();
      const wf: any =
        num.workflow || (session?.workflowId ? await Workflow.findById(session.workflowId) : null);
      if (!wf?.steps?.[nextStepId]) return;
      await processWorkflowStep(
        nextStepId,
        wf.steps,
        wf,
        num.accessToken,
        num.phoneNumberId,
        customerNumber,
        userId,
        num.tenantId || null,
        baseUrl
      );
    },
  };
}

// ===========================================================================
// WORKFLOW STEP PROCESSOR
// ===========================================================================
async function processWorkflowStep(
  stepId: string,
  steps: Record<string, any>,
  matchedWorkflow: any,
  accessToken: string,
  phoneNumberId: string,
  customerNumber: string,
  userId: string,
  tenantId: string | null,
  baseUrl: string
) {
  const step = steps[stepId];
  if (!step) return;

  // Logic & action steps (If/Else, Business Hours, A/B, Go To, Template, Drip, Tags, Pipeline, Sheet, Webhook)
  if (isActionStep(step.stepType)) {
    const result = await runActionStep(step, { userId, tenantId, accessToken, phoneNumberId, phone: customerNumber, workflow: matchedWorkflow });
    if (!result) return;
    if ("jump" in result) {
      const wf = result.jump.workflow;
      return await processWorkflowStep(result.jump.stepId, wf.steps, wf, accessToken, phoneNumberId, customerNumber, userId, tenantId, baseUrl);
    }
    for (const target of exitTargets(step, steps, result.handle)) {
      await processWorkflowStep(target, steps, matchedWorkflow, accessToken, phoneNumberId, customerNumber, userId, tenantId, baseUrl);
    }
    return;
  }

  if (step.stepType === "delay_node") {
    if (step.delaySeconds > 0) {
      await new Promise((r) =>
        setTimeout(r, step.delaySeconds * 1000)
      );
    }

    if (step.nextStepId) {
      return await processWorkflowStep(
        step.nextStepId,
        steps,
        matchedWorkflow,
        accessToken,
        phoneNumberId,
        customerNumber,
        userId,
        tenantId,
        baseUrl
      );
    }

    return;
  }

  if (step.stepType === "opt_in_node") {
    await addOptOutNumber(customerNumber, userId, tenantId);

    if (step.nextStepId) {
      return await processWorkflowStep(
        step.nextStepId,
        steps,
        matchedWorkflow,
        accessToken,
        phoneNumberId,
        customerNumber,
        userId,
        tenantId,
        baseUrl
      );
    }

    return;
  }

  if (step.stepType === "tag_node") {
    if (step.selectedTag) {
      await applyTagToContact(
        customerNumber,
        step.selectedTag,
        userId
      );
    }

    if (step.nextStepId) {
      return await processWorkflowStep(
        step.nextStepId,
        steps,
        matchedWorkflow,
        accessToken,
        phoneNumberId,
        customerNumber,
        userId,
        tenantId,
        baseUrl
      );
    }

    return;
  }

  if (step.stepType === "appointment_node") {
    await startAppointmentBooking(
      buildBookingCtx(
        { userId, tenantId, accessToken, phoneNumberId, workflow: matchedWorkflow },
        customerNumber,
        baseUrl
      ),
      step,
      matchedWorkflow._id
    );
    return;
  }

  if (step.stepType === "form_node" && step.selectedForm) {
    const formData = await Form.findById(step.selectedForm);

    if (!formData || !formData.fields.length) return;

    // As a real form inside WhatsApp. When WhatsApp doesn't take it, the questions are asked one by one.
    if (formData.native) {
      const owner = (await numberOwners(phoneNumberId)).find((o) => String(o.userId) === String(userId));
      const sent = await sendWhatsAppForm(formData.toObject(), { userId, phoneNumberId, token: accessToken, wabaId: owner?.wabaId || "" }, customerNumber.replace(/\D/g, ""), { limitUser: userId }).then(() => true, (e: any) => { console.error("[WORKFLOW] whatsapp form:", e?.message); return false; });
      if (sent) return;
    }

    await upsertSession(customerNumber, userId, {
      formId: formData._id,
      formFieldIndex: 0,
      workflowId: matchedWorkflow._id,
      currentStepId: step.id,
      updatedAt: new Date(),
    });

    await FormResponse.findOneAndUpdate(
      {
        formId: formData._id,
        phone: customerNumber,
        status: "incomplete",
      },
      {
        $set: {
          userId,
          data: {},
          status: "incomplete",
        },
      },
      { upsert: true, new: true }
    );

    await sendWorkflowWhatsAppMessage(
      accessToken,
      phoneNumberId,
      customerNumber,
      {
        message: `*${formData.name}*\n\n${formData.fields[0].label}`,
        stepType: "text",
      },
      baseUrl
    );

    await chargeOutgoingMessage(
      userId,
      customerNumber,
      "Form Initiation Message Charge"
    );

    return;
  }

  await sendWorkflowWhatsAppMessage(
    accessToken,
    phoneNumberId,
    customerNumber,
    step,
    baseUrl
  );

  await saveOutgoingWorkflowMessage(
    userId,
    customerNumber,
    phoneNumberId,
    step
  );

  await upsertSession(customerNumber, userId, {
    workflowId: matchedWorkflow._id,
    currentStepId: step.id,
    formId: null,
    formFieldIndex: 0,
    updatedAt: new Date(),
  });

  await startWorkflowInactivityTimer(
    customerNumber,
    userId,
    matchedWorkflow._id.toString(),
    accessToken,
    phoneNumberId,
    baseUrl
  );

  if (step.nextStepId) {
    return await processWorkflowStep(
      step.nextStepId,
      steps,
      matchedWorkflow,
      accessToken,
      phoneNumberId,
      customerNumber,
      userId,
      tenantId,
      baseUrl
    );
  }
}

// ===========================================================================
// WHATSAPP MESSAGE SENDER
// ===========================================================================
async function sendWorkflowWhatsAppMessage(
  accessToken: string,
  phoneNumberId: string,
  to: string,
  step: any,
  baseUrl: string
) {
  const sendMessage = async (payload: any) => {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        console.error(
          "❌ WhatsApp API ERROR:",
          JSON.stringify(await res.json(), null, 2)
        );
      }
    } catch {}
  };

  if (step.stepType === "call_action" && step.phoneNumber) {
    return sendMessage({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        header: {
          type: "text",
          text: step.urlLabel || "Call",
        },
        body: {
          text: step.message || "",
        },
        action: {
          name: "cta_url",
          parameters: {
            display_text: step.urlLabel || "Call",
            url: `${baseUrl}/api/redirect-call?number=${encodeURIComponent(step.phoneNumber)}`,
          },
        },
      },
    });
  }

  if (step.stepType === "url_action" && step.url) {
    let url = step.url.trim();
    if (!url.startsWith("http")) url = "https://" + url;

    return sendMessage({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        header: {
          type: "text",
          text: step.urlLabel || "Open",
        },
        body: {
          text: step.message || "",
        },
        action: {
          name: "cta_url",
          parameters: {
            display_text: step.urlLabel || "Open",
            url,
          },
        },
      },
    });
  }

  if (
    step.mediaUrl &&
    ["image", "video", "document"].includes(step.mediaType)
  ) {
    const mediaId = await uploadMediaToMetaFromUrl(
      phoneNumberId,
      accessToken,
      step.mediaUrl
    );

    if (mediaId) {
      const p: any = {
        messaging_product: "whatsapp",
        to,
        type: step.mediaType,
      };

      if (step.mediaType === "image") {
        p.image = {
          id: mediaId,
          caption: step.message || undefined,
        };
      } else if (step.mediaType === "video") {
        p.video = {
          id: mediaId,
          caption: step.message || undefined,
        };
      } else {
        p.document = {
          id: mediaId,
          caption: step.message || undefined,
          filename: "Document",
        };
      }

      return sendMessage(p);
    }
  }

  if (step.buttons?.length > 0) {
    const valid = step.buttons.filter((b: any) => b.label?.trim());

    if (valid.length > 3) {
      return sendMessage({
        messaging_product: "whatsapp",
        to,
        type: "interactive",
        interactive: {
          type: "list",
          body: {
            text: step.message || "Select",
          },
          action: {
            button: "Options",
            sections: [
              {
                title: "Menu",
                rows: valid.slice(0, 10).map((b: any) => ({
                  id: b.id,
                  title: b.label.substring(0, 24),
                })),
              },
            ],
          },
        },
      });
    }

    return sendMessage({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text: step.message || "",
        },
        action: {
          buttons: valid.slice(0, 3).map((b: any) => ({
            type: "reply",
            reply: {
              id: b.id,
              title: b.label.substring(0, 20),
            },
          })),
        },
      },
    });
  }

  return sendMessage({
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: {
      body: step.message || "",
      preview_url: true,
    },
  });
}

// ===========================================================================
// TAG & OPT-OUT HELPERS
// ===========================================================================
async function applyTagToContact(
  phoneNumber: string,
  tagId: string,
  userId: string
) {
  try {
    const { default: Contact } = await import("@/models/Contact");
    const { default: Tag } = await import("@/models/Tag");

    const tag = await Tag.findById(tagId).lean();

    if (tag) {
      await Contact.findOneAndUpdate(
        { phone: phoneNumber, userId },
        { $addToSet: { tags: tag.name } },
        { upsert: true }
      );
    }
  } catch (err) {}
}

async function addOptOutNumber(
  phoneNumber: string,
  userId: string,
  tenantId: string | null = null
) {
  try {
    const { default: OptNumber } = await import("@/models/OptNumber");

    if (!(await OptNumber.findOne({ phoneNumber, userId }))) {
      await OptNumber.create({
        phoneNumber,
        userId,
        tenantId,
        createdBy: userId,
      });
    }
  } catch (err) {}
}

// ===========================================================================
// MAIN WEBHOOK POST HANDLER
// ===========================================================================
/**
 * Atomically claim an incoming WhatsApp message id. Returns false if another delivery of the
 * same message already claimed it (the unique index on Cache.key makes this race-free).
 */
async function claimIncomingMessage(messageId: string | undefined): Promise<boolean> {
  if (!messageId) return true;
  try {
    await Cache.create({
      key: `wa-incoming:${messageId}`,
      value: "1",
      expireAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    });
    return true;
  } catch (err: any) {
    if (err?.code === 11000) return false; // duplicate key: already being handled
    console.error("[WEBHOOK] Could not claim message, processing anyway:", err?.message);
    return true;
  }
}

export async function POST(req: NextRequest) {
  try {
    await connectDB();

    const forwardedProto =
      req.headers.get("x-forwarded-proto") ||
      (req.headers.get("host")?.includes("localhost") ? "http" : "https");

    const baseUrl = `${forwardedProto}://${req.headers.get("x-forwarded-host") || req.headers.get("host")}`;

    const body = await req.json();

    if (!body?.entry) {
      return NextResponse.json({ success: true });
    }

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        // Meta changed something about a number or template: look at it and warn the owner (lib/number-health.ts)
        if (HEALTH_FIELDS.includes(change.field) && /^\d{5,20}$/.test(String(entry.id)))
          await handOver("integrations", "number-health", { wabaId: String(entry.id) }, `health:${entry.id}`).catch((e) => console.error("[WEBHOOK] health:", e?.message));
        try {
          if (await takePhoneApp(change, entry.id)) continue;
        } catch (e: any) {
          // Meta sends it again; old chats come only once
          console.error("[WEBHOOK] phone app:", e?.message);
          return NextResponse.json({ success: false }, { status: 500 });
        }
        if (change.field === "calls") {
          await handleCallWebhook(change.value).catch((e: any) => console.error("[WEBHOOK] calls:", e?.message));
          continue;
        }
        if (change.field !== "messages") continue;

        const value = change.value;
        if (!value) continue;

        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) continue;

        // Every dashboard that has this number, the first one that added it at the start
        const owners = await numberOwners(phoneNumberId);
        if (!owners.length) continue;

        // Upsert contact name
        const contactInfo = value.contacts?.[0];

        if (contactInfo?.profile?.name && contactInfo?.wa_id) {
          try {
            const { default: Contact } = await import("@/models/Contact");

            for (const o of owners) {
              await Contact.findOneAndUpdate(
                {
                  phone: contactInfo.wa_id,
                  userId: o.userId,
                },
                {
                  name: contactInfo.profile.name,
                },
                {
                  upsert: true,
                }
              );
            }
          } catch {}
        }

        // -------------------- Incoming messages --------------------
        for (const msg of value.messages || []) {
          // An emoji on a message; without one it was taken away
          if (msg.type === "reaction" && msg.reaction?.message_id)
            await Message.collection.updateMany({ whatsappMessageId: String(msg.reaction.message_id), whatsappPhoneNumberId: phoneNumberId }, { $set: { reactionIn: String(msg.reaction.emoji || "").slice(0, 16) } }).catch((e: any) => console.error("[WEBHOOK] reaction:", e?.message));
          if (msg.type === "reaction" || msg.type === "system") continue;
          if (msg.type === "edit" || msg.type === "revoke") {
            await changeMessage(msg, phoneNumberId).catch((e: any) => console.error("[WEBHOOK] change:", e?.message));
            continue;
          }
          // Only the phone app can show it. Under another id, because the real message can still follow; nobody answers this one.
          if (msg.type === "unsupported" && msg.errors?.some((e: any) => Number(e.code) === 131060)) {
            const note = { ...msg, id: `${msg.id}:phone`, type: "text", text: { body: "[This message can only be read in the WhatsApp Business app]" } };
            let fresh = false;
            for (const o of owners) if (await processAndSaveMessage(note, o)) fresh = true;
            if (fresh) await noteUnread(phoneNumberId, msg.from);
            continue;
          }
          const card = takeCard(msg);

          // ADDED: Find the WhatsApp profile name belonging to this sender.
          const senderInfo = (value.contacts || []).find(
            (contact: any) =>
              String(contact.wa_id) === String(msg.from)
          );

          // Which Facebook / Instagram ad this chat came from, if any.
          // Read by number, so every dashboard with the number sees it.
          await captureAdReferral(msg, owners[0], senderInfo?.profile?.name || "");

          let saved = false;
          for (const o of owners) {
            const copy = await processAndSaveMessage(msg, o);
            // Meta retries webhooks; only report messages seen for the first time.
            if (!copy) continue;
            saved = true;
            emitEvent(o.userId, "message.received", {
              phone: msg.from,
              name: senderInfo?.profile?.name || "",
              text: copy.text,
              type: copy.messageType,
              messageId: msg.id,
              phoneNumberId,
              receivedAt: msg.timestamp ? new Date(parseInt(msg.timestamp) * 1000).toISOString() : new Date().toISOString(),
            });
          }

          // Meta re-sends a webhook when we answer slowly (e.g. while the AI agent is thinking).
          // A message must trigger workflows / AI replies / orders only once, or the customer
          // gets the same reply several times.
          if (!saved || !(await claimIncomingMessage(msg.id))) {
            console.log(`[WEBHOOK] Skipping already-processed message ${msg.id}`);
            continue;
          }

          await saveCardTap(msg, card, owners.map((o) => o.userId)).catch((e: any) => console.error("[WEBHOOK] card:", e?.message));
          // Stars for a chat: nothing to answer, so it is not unread either
          if (await handleRatingReply(msg, owners).catch((e: any) => { console.error("[WEBHOOK] rating:", e?.message); return false; })) continue;
          await noteUnread(phoneNumberId, msg.from);
          await shareChat(owners, msg.from).catch((e: any) => console.error("[WEBHOOK] sharing:", e?.message));
          {
            const said = parseMessage(msg);
            after(() => pushChat(owners, String(msg.from).replace(/\D/g, ""), { title: senderInfo?.profile?.name || `+${msg.from}`, body: said.text || "New message" }).catch((e: any) => console.error("[WEBHOOK] push:", e?.message)));
          }
          if (msg.interactive?.call_permission_reply) continue;
          const filled = await handleFormReply(msg, owners).catch((e: any) => { console.error("[WEBHOOK] form:", e?.message); return !!msg.interactive?.nfm_reply; });
          if (typeof filled === "object") await goOnWith(filled, filled.owner, msg.from, baseUrl);
          if (filled) continue;
          if (await handleQuoteReply(msg, owners).catch((e: any) => { console.error("[WEBHOOK] quote:", e?.message); return false; })) continue;

          // Orders placed from the WhatsApp cart: save, reply, start checkout in chat.
          if (msg.type === "order") {
            try {
              const num = await cartOwner(msg, owners);
              const order = await saveWhatsAppOrder(
                msg,
                String(num.userId),
                phoneNumberId,
                senderInfo?.profile?.name || ""
              );
              if (order) {
                for (const o of owners) emitEvent(o.userId, "order.created", {
                  orderId: String(order._id),
                  orderNumber: order.orderNumber || "",
                  phone: msg.from,
                  name: senderInfo?.profile?.name || "",
                  summary: describeOrder(msg.order),
                  items: (msg.order?.product_items || []).map((i: any) => ({
                    productId: i.product_retailer_id,
                    quantity: Number(i.quantity || 0),
                    price: Number(i.item_price || 0),
                    currency: i.currency,
                  })),
                });
                await onOrderReceived(order, {
                  userId: String(num.userId),
                  phoneNumberId: num.phoneNumberId,
                  token: num.accessToken,
                });
              }
            } catch (orderErr) {
              console.error("❌ Failed to save WhatsApp order:", orderErr);
            }
            continue; // don't let workflows / AI agent answer a cart order
          }

          // One customer, one answer: the dashboards get their turn until one of them handles the message.
          const inTurn = await ownersInTurn(msg.from, extractButtonPayload(msg), owners);

          // Address replies and payment buttons for an open checkout.
          try {
            let checkout = false;
            for (const o of inTurn) if ((checkout = await handleCheckoutReply(msg, o))) break;
            if (checkout) continue;
          } catch (checkoutErr) {
            console.error("❌ Checkout reply handling failed:", checkoutErr);
          }

          // ADDED: Automatically classify the reply into a Lead Type.
          for (const o of owners) await captureLeadFromReply(msg, o, senderInfo?.profile?.name || "");

          // "STOP", "START" and "points", before workflows and the AI. Not while a form or a checkout is waiting for an answer (above).
          if (["text", "button", "interactive"].includes(msg.type)) {
            const said = parseMessage(msg).text;
            const done = await handleStopWord(msg.from, said, owners)
              .then((yes) => yes || handlePointsWord(msg.from, said, owners))
              .catch((e: any) => { console.error("[WEBHOOK] words:", e?.message); return false; });
            if (done) {
              await handleCampaignReply(msg, owners);
              continue;
            }
          }

          // Existing workflow handling
          let handledByWorkflow = false;
          for (const o of inTurn) if ((handledByWorkflow = await executeWorkflowsForMessage(msg, o, baseUrl))) break;

          if (!handledByWorkflow) {
            // The AI can take several seconds. Reply after Meta has its 200 OK,
            // so Meta doesn't time out and re-send the message.
            after(async () => {
              // "Pause AI" means a person is answering this chat; when the shop is closed the customer is told
              if (!(await isAiPaused(phoneNumberId, msg.from)))
                for (const o of inTurn)
                  // Without AI tokens the agent is silent
                  if ((await Agent.exists({ userId: o.userId, active: true, "channels.whatsapp": { $ne: false } })) && (await aiReady(o.userId))) return handleAIAgentMessage(msg, o, baseUrl);
              await sendAway(msg.from, inTurn).catch((e: any) => console.error("[WEBHOOK] away:", e?.message));
            });
          }

          await handleCampaignReply(msg, owners);
        }

        // -------------------- Status callbacks --------------------
        // Only stored here; the delivery worker saves them (lib/delivery-updates.ts)
        const deliveries = await takePaymentNews(value.statuses);
        if (deliveries.length) await storeDeliveryUpdates(owners[0].userId, deliveries);
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("❌ [WEBHOOK] Fatal Error:", error);
    return NextResponse.json({ success: true });
  }
}

// ===========================================================================
// CAMPAIGN REPLY HANDLER
// ===========================================================================
/** The reply counts for the campaign message it answers, or else the last one this person got, whichever dashboard sent it. */
async function handleCampaignReply(msg: any, owners: NumberOwner[]) {
  try {
    const phone = msg.from;

    let text = "";

    if (msg.type === "text") {
      text = msg.text?.body || "";
    } else if (msg.type === "button") {
      text = msg.button?.text || msg.button?.payload || "";
    } else if (msg.type === "interactive") {
      text =
        msg.interactive?.button_reply?.title ||
        msg.interactive?.list_reply?.title ||
        "";
    }

    if (!text) text = "[Media/Non-text reply]";

    const replyTime = msg.timestamp
      ? new Date(parseInt(msg.timestamp) * 1000)
      : new Date();

    const mine = { userId: { $in: owners.map((o) => o.userId) }, phone };
    // A tapped button or a quoted message says which one. A campaign that has not reached this person yet has no reply
    const report =
      (msg.context?.id && (await CampaignReport.findOne({ ...mine, sentWamid: String(msg.context.id) }))) ||
      (await CampaignReport.findOne({ ...mine, status: { $in: ["sent", "delivered", "read", "replied"] } }).sort({ createdAt: -1 }));

    if (report) {
      await CampaignReport.updateOne(
        { _id: report._id },
        {
          $set: {
            status: "replied",
            repliedAt: replyTime,
          },
          $push: {
            replies: text,
            replyTimes: replyTime,
          },
        }
      );

      await Cache.deleteOne({
        key: `billing:${report.userId}`,
      }).catch(() => {});

      await Cache.deleteOne({
        key: `dashboard:${report.userId}`,
      }).catch(() => {});
    }
  } catch (err) {}
}