/* eslint-disable @typescript-eslint/no-explicit-any */
import { takePaymentNews } from "@/lib/payment-requests";
import { saveCardTap, takeCard } from "@/lib/card-taps";
import { keepSoon } from "@/lib/chat-file-store";
import { noteUnread } from "@/lib/chat-state";
import { handleRatingReply } from "@/lib/chat-rating";
import { handleQuoteReply } from "@/lib/quotes";
import { handleCallWebhook } from "@/lib/calls";
import { shareChat } from "@/lib/assign";
import { pushChat } from "@/lib/push";
import { handleTicketAnswer, type GoOn } from "@/lib/ticket-step";
import { handleFormReply, sendWhatsAppForm } from "@/lib/whatsapp-forms";
import { handleStopWord } from "@/lib/stop-words";
import { handlePointsWord } from "@/lib/loyalty";
import { sharedContactText } from "@/lib/shared-card";
import { changeMessage, takePhoneApp } from "@/lib/phone-app";
import { isClientVerifyToken } from "@/lib/meta-app";
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Message from "@/models/Message";
import Workflow from "@/models/Workflow";
import Session from "@/models/Session";
import Form from "@/models/Form";
import FormResponse from "@/models/FormResponse";
import Campaign from "@/models/Campaign";
import fs from "fs";
import path from "path";
import { isActionStep, runActionStep, exitTargets } from "@/lib/workflow-actions";
import { captureAdReferral } from "@/lib/ad-referrals";

export const runtime = "nodejs";

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || "watiX_webhook_verify_2024";
const workflowTimers = new Map<string, NodeJS.Timeout>();
const formTimers = new Map<string, NodeJS.Timeout>();

/**
 * ⚠️ REQUIRED index — run once on MongoDB. This is a multikey index on the
 * array subfield, and is what makes the sentWamid lookup below O(1) instead
 * of a full collection scan on every single status webhook event:
 *
 *   db.campaigns.createIndex({ "reportData.sentWamid": 1 })
 */

// ✅ STATUS PRIORITY HELPER FUNCTION
const statusPriority: Record<string, number> = {
  "pending": 1, "queued": 2, "sent": 3, "delivered": 4, "read": 5
};

function shouldUpdateStatus(currentStatus: string, newStatus: string): boolean {
  const currentPriority = statusPriority[currentStatus] || 0;
  const newPriority = statusPriority[newStatus] || 0;
  if (newStatus === "failed" || newStatus === "invalid") {
    return currentPriority < 4 && currentStatus !== "failed" && currentStatus !== "invalid";
  }
  if (currentStatus === "failed" || currentStatus === "invalid") return false;
  return newPriority > currentPriority;
}

// Normalize a phone string to its last 10 digits — used only as a FALLBACK
// for old reportData rows that predate the sentWamid field being saved.
function normalizePhone(val: any): string {
  const digits = String(val || "").replace(/\D/g, "");
  return digits.slice(-10);
}

// ============================================================================
// ✅ NEW: Build the "outgoing message" representation (text, media, buttons)
// for ANY step we send via the workflow engine, so it can be saved to the
// Message collection and rendered correctly in the live chat UI.
// ============================================================================
type OutgoingPayload = {
  text: string;
  messageType: string;
  mediaUrl: string | null;
  buttons: Array<{ type: string; text: string; url?: string; phone_number?: string }>;
};

function buildOutgoingMessagePayload(step: any): OutgoingPayload {
  let text = step.message || "";
  let messageType = "text";
  let mediaUrl: string | null = null;
  let buttons: OutgoingPayload["buttons"] = [];

  // --- Call action (phone CTA button) ---
  if (step.stepType === "call_action" && step.phoneNumber) {
    text = step.message || step.urlLabel || step.phoneNumber || "";
    buttons = [
      {
        type: "phone_number",
        text: step.urlLabel || "Call",
        phone_number: step.phoneNumber,
      },
    ];
    return { text, messageType, mediaUrl, buttons };
  }

  // --- URL action (link CTA button) ---
  if (step.stepType === "url_action" && step.url) {
    let url = step.url.trim();
    if (!url.startsWith("http")) url = "https://" + url;
    text = step.message || step.urlLabel || step.url || "";
    buttons = [
      {
        type: "url",
        text: step.urlLabel || "Open",
        url,
      },
    ];
    return { text, messageType, mediaUrl, buttons };
  }

  // --- Media attached directly to a message step (image/video/document) ---
  if (step.mediaUrl && ["image", "video", "document"].includes(step.mediaType)) {
    messageType = step.mediaType;
    mediaUrl = step.mediaUrl;
  }

  // --- Quick-reply / list buttons on a message step ---
  if (step.buttons?.length > 0) {
    const valid = step.buttons.filter((b: any) => b.label?.trim());
    if (valid.length > 0) {
      buttons = valid.map((b: any) => ({ type: "quick_reply", text: b.label }));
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
  const { text, messageType, mediaUrl, buttons } = buildOutgoingMessagePayload(step);
  await Message.create({
    userId,
    phone: customerNumber,
    text,
    direction: "out",
    messageType,
    mediaUrl,
    templateButtons: buttons.length > 0 ? JSON.stringify(buttons) : undefined,
    status: "sent",
    whatsappPhoneNumberId: phoneNumberId,
    senderNumber: phoneNumberId,
  });
}

const clearWorkflowTimer = (phone: string) => {
  const timerId = workflowTimers.get(phone);
  if (timerId) { clearInterval(timerId); workflowTimers.delete(phone); }
};

const startWorkflowInactivityTimer = (
  phone: string,
  userId: string,
  workflowId: string,
  accessToken: string,
  phoneNumberId: string,
  baseUrl: string
) => {
  clearWorkflowTimer(phone);

  (async () => {
    try {
      await connectDB();
      const wf = await Workflow.findById(workflowId);
      if (!wf || !wf.steps) return;

      const inactivityNode = Object.values(wf.steps).find(
        (s: any) => s.stepType === "inactivity_node"
      ) as any;
      if (!inactivityNode) return;

      const delaySeconds = inactivityNode.delaySeconds || 30;
      const repeatCount = inactivityNode.repeatCount || 1;
      const message = inactivityNode.message || "Are you still there?";
      let sentCount = 0;

      const timerId = setInterval(async () => {
        try {
          const session = await Session.findOne({ phone, userId });

          if (session && session.formId) {
            clearWorkflowTimer(phone);
            return;
          }

          if (sentCount < repeatCount) {
            await sendWorkflowWhatsAppMessage(
              accessToken,
              phoneNumberId,
              phone,
              { message, stepType: "text" },
              baseUrl
            );

            await Message.create({
              userId,
              phone,
              text: message,
              direction: "out",
              messageType: "text",
              status: "sent",
              whatsappPhoneNumberId: phoneNumberId,
              senderNumber: phoneNumberId,
            });

            sentCount++;
          } else {
            clearWorkflowTimer(phone);
          }
        } catch (err) {
          console.error("Inactivity timer error:", err);
          clearWorkflowTimer(phone);
        }
      }, delaySeconds * 1000);

      workflowTimers.set(phone, timerId);
    } catch (err) {
      console.error("Failed to start inactivity timer:", err);
    }
  })();
};

const startFormInactivityTimer = (phone: string, userId: string, formId: string, fieldIndex: number, field: any, form: any, accessToken: string, phoneNumberId: string, baseUrl: string) => {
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
        if (!checkSession || !checkSession.formId || checkSession.formFieldIndex !== fieldIndex) { 
          clearInterval(intervalId); 
          formTimers.delete(phone);
          return; 
        }
        if (remindersSent < field.repeatCount) {
          await sendWorkflowWhatsAppMessage(accessToken, phoneNumberId, phone, { message: field.delayMessage, stepType: "text" }, baseUrl);
          remindersSent++;
        } else {
          clearInterval(intervalId);
          formTimers.delete(phone);
          const abandonmentStep = { message: form.abandonmentMessage || "It seems you are busy. Click below to restart.", stepType: "message", buttons: [{ id: `restart_form_${formId}`, label: "🔄 Restart Form", nextStepId: null }] };
          await sendWorkflowWhatsAppMessage(accessToken, phoneNumberId, phone, abandonmentStep, baseUrl);
          checkSession.formId = null; checkSession.formFieldIndex = 0; await checkSession.save();
          await FormResponse.updateOne({ formId, phone, status: "incomplete" }, { $set: { status: "abandoned" } });
        }
      } catch (err) { console.error("Form timer error:", err); clearInterval(intervalId); formTimers.delete(phone); }
    }, field.delaySeconds * 1000);
    
    formTimers.set(phone, intervalId);
  }
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");
  if (mode === "subscribe" && (token === VERIFY_TOKEN || isClientVerifyToken(token))) return new NextResponse(challenge || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

async function findUserByPhoneNumberId(phoneNumberId: string) {
  const user = await User.findOne({ $or: [{ whatsappPhoneNumberId: phoneNumberId }, { "whatsappNumbers.whatsappPhoneNumberId": phoneNumberId }] }).lean();
  if (!user) return null;
  let matchedNumber: any = null;
  if (user.whatsappNumbers && user.whatsappNumbers.length > 0) {
    matchedNumber = user.whatsappNumbers.find((n: any) => n.whatsappPhoneNumberId === phoneNumberId && n.whatsappAccessToken);
  }
  if (!matchedNumber && user.whatsappPhoneNumberId === phoneNumberId && user.whatsappAccessToken) {
    matchedNumber = { whatsappPhoneNumberId: user.whatsappPhoneNumberId, whatsappAccessToken: user.whatsappAccessToken, wabaId: user.wabaId, name: "Default Number" };
  }
  if (!matchedNumber) return null;
  return { 
    userId: user._id, 
    tenantId: (user as any).tenantId || (user as any).parentTenantId || null, 
    name: (matchedNumber as any).name || user.name || "Unknown", 
    phoneNumberId: (matchedNumber as any).whatsappPhoneNumberId, 
    accessToken: (matchedNumber as any).whatsappAccessToken, 
    wabaId: (matchedNumber as any).wabaId || user.wabaId 
  };
}

async function getAllWhatsappNumbersFromDB() {
  const users = await User.find({}).lean();
  const numbers: any[] = [];
  for (const user of users) {
    if (user.whatsappNumbers && user.whatsappNumbers.length > 0) {
      for (const n of user.whatsappNumbers) {
        if (n.whatsappPhoneNumberId && n.whatsappAccessToken) numbers.push({ userId: user._id, name: n.name || user.name || "Unknown", phoneNumberId: n.whatsappPhoneNumberId, accessToken: n.whatsappAccessToken, wabaId: n.wabaId || user.wabaId });
      }
    }
    if (user.whatsappPhoneNumberId && user.whatsappAccessToken) {
      if (!numbers.some((n) => n.phoneNumberId === user.whatsappPhoneNumberId)) numbers.push({ userId: user._id, name: user.name || "Unknown", phoneNumberId: user.whatsappPhoneNumberId, accessToken: user.whatsappAccessToken, wabaId: user.wabaId });
    }
  }
  return numbers;
}

async function forcePullMessages(num: any, baseUrl: string) {
  try {
    const since = Math.floor((Date.now() - 5000) / 1000);
    const res = await fetch(`https://graph.facebook.com/v21.0/${num.phoneNumberId}/messages?fields=id,from,type,text,image,video,audio,document,location,contacts,interactive,button,timestamp&limit=50&since=${since}`, { headers: { Authorization: `Bearer ${num.accessToken}` } });
    if (!res.ok) return;
    const data = await res.json();
    for (const msg of data.data || []) { if (msg.from) { await processAndSaveMessage(msg, num); await executeWorkflowsForMessage(msg, num, baseUrl); } }
  } catch (err) { console.error(`❌ [PULL] Exception:`, err); }
}

function parseMessage(msg: any) {
  let text = "", messageType = "text", mediaId: string | null = null;
  switch (msg.type) {
    case "text": text = msg.text?.body || ""; break;
    case "button": text = msg.button?.text || msg.button?.payload || ""; messageType = "text"; break;
    case "interactive": text = msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || (msg.interactive?.nfm_reply ? "📋 Form filled in" : msg.interactive?.call_permission_reply ? (msg.interactive.call_permission_reply.response === "accept" ? "✅ You may call this customer now" : "❌ The customer does not want calls") : "") || ""; break;
    case "image": text = msg.image?.caption || ""; messageType = "image"; mediaId = msg.image?.id || null; break;
    case "video": text = msg.video?.caption || ""; messageType = "video"; mediaId = msg.video?.id || null; break;
    case "document": text = msg.document?.filename || "Document"; messageType = "document"; mediaId = msg.document?.id || null; break;
    case "audio": messageType = "audio"; mediaId = msg.audio?.id || null; break;
    case "sticker": messageType = "sticker"; mediaId = msg.sticker?.id || null; break;
    case "location": text = `Location: ${msg.location?.latitude ?? ""},${msg.location?.longitude ?? ""}`; break;
    case "contacts": text = sharedContactText(msg); break;
    default: text = `[${msg.type}]`; break;
  }
  return { text, messageType, mediaId };
}

function extractButtonPayload(msg: any): string | null {
  if (msg.type === "interactive") return msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || null;
  if (msg.type === "button") return msg.button?.payload || msg.button?.text || null;
  return null;
}

async function processAndSaveMessage(msg: any, num: any) {
  const exists = await Message.findOne({ whatsappMessageId: msg.id }).lean();
  if (exists) {
    if (!(exists as any).whatsappPhoneNumberId && num.phoneNumberId) await Message.updateOne({ _id: (exists as any)._id }, { $set: { whatsappPhoneNumberId: num.phoneNumberId } });
    return;
  }
  const { text, messageType, mediaId } = parseMessage(msg);
  await Message.create({ userId: num.userId, phone: msg.from, text, direction: "in", messageType, mediaUrl: mediaId, whatsappMessageId: msg.id, status: "delivered", whatsappPhoneNumberId: num.phoneNumberId, senderNumber: msg.from, ...(msg.context?.id ? { replyToId: String(msg.context.id) } : {}), createdAt: msg.timestamp ? new Date(parseInt(msg.timestamp) * 1000) : new Date() });
  keepSoon(mediaId, num.accessToken);
  await noteUnread(num.phoneNumberId, msg.from);
}

async function uploadMediaToMetaFromUrl(phoneNumberId: string, accessToken: string, mediaUrl: string): Promise<string | null> {
  try {
    if (/^\d+$/.test(mediaUrl)) return mediaUrl;
    let blob: Blob | null = null; let filename = "media";
    if (mediaUrl.startsWith("/uploads/") || mediaUrl.startsWith("/public/")) {
      const localPath = path.join(process.cwd(), "public", mediaUrl);
      if (fs.existsSync(localPath)) { blob = new Blob([fs.readFileSync(localPath)]); filename = `media${path.extname(localPath).toLowerCase()}`; }
    } else if (mediaUrl.startsWith("http")) {
      const res = await fetch(mediaUrl); if (res.ok) { blob = await res.blob(); filename = `media${path.extname(new URL(mediaUrl).pathname).toLowerCase() || ".bin"}`; }
    } else {
      const base = process.env.NEXTAUTH_URL || ""; if (base) { const res = await fetch(`${base}${mediaUrl.startsWith("/") ? "" : "/"}${mediaUrl}`); if (res.ok) { blob = await res.blob(); filename = `media${path.extname(new URL(base).pathname).toLowerCase() || ".bin"}`; } }
    }
    if (!blob) return null;
    const formData = new FormData(); formData.append("file", blob, filename); formData.append("messaging_product", "whatsapp");
    const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/media`, { method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, body: formData });
    const data = await res.json(); return data.id || null;
  } catch (err) { console.error(`❌ [MEDIA] Upload failed:`, err); return null; }
}

/** The ticket is made: the workflow goes on after that step. */
async function goOnWith(next: GoOn, num: any, phone: string, baseUrl: string) {
  for (const id of next.targets) await processWorkflowStep(id, next.workflow.steps, next.workflow, num.accessToken, num.phoneNumberId, phone, num.userId.toString(), num.tenantId, baseUrl);
}

async function executeWorkflowsForMessage(msg: any, num: any, baseUrl: string) {
  try {
    // Someone in the middle of the questions for a ticket; a photo is an answer too
    const ticket = await handleTicketAnswer(msg, num);
    if (typeof ticket === "object") await goOnWith(ticket, num, msg.from, baseUrl);
    if (ticket) return;

    if (!["text", "button", "interactive"].includes(msg.type)) return;
    const incomingText = parseMessage(msg).text;
    const buttonPayload = extractButtonPayload(msg);
    if (!incomingText && !buttonPayload) return;

    clearWorkflowTimer(msg.from);

    const activeSession = await Session.findOne({ phone: msg.from, userId: num.userId });
    
    if (activeSession && activeSession.formId) {
      if (buttonPayload && buttonPayload.startsWith("restart_form_")) {
        // Fall through
      } else {
        const form = await Form.findById(activeSession.formId);
        if (!form) { await Session.deleteOne({ _id: activeSession._id }); return; }

        const fieldIndex = activeSession.formFieldIndex;
        const currentField = form.fields[fieldIndex];
        if (!currentField) { await Session.deleteOne({ _id: activeSession._id }); return; }

        if (currentField.required && !incomingText.trim()) {
          await sendWorkflowWhatsAppMessage(num.accessToken, num.phoneNumberId, msg.from, { message: "⚠️ This field is required. Please enter a valid response.", stepType: "text" }, baseUrl);
          return;
        }

        await FormResponse.updateOne({ formId: form._id, phone: msg.from, status: "incomplete" }, { $set: { [`data.${currentField.label}`]: incomingText } });

        if (formTimers.has(msg.from)) { clearInterval(formTimers.get(msg.from) as NodeJS.Timeout); formTimers.delete(msg.from); }

        const nextFieldIndex = fieldIndex + 1;
        if (nextFieldIndex < form.fields.length) {
          const nextField = form.fields[nextFieldIndex];
          activeSession.formFieldIndex = nextFieldIndex;
          await activeSession.save();
          await sendWorkflowWhatsAppMessage(num.accessToken, num.phoneNumberId, msg.from, { message: nextField.label, stepType: "text" }, baseUrl);
          startFormInactivityTimer(msg.from, num.userId.toString(), form._id.toString(), nextFieldIndex, nextField, form, num.accessToken, num.phoneNumberId, baseUrl);
          return;
        } else {
          await FormResponse.updateOne({ formId: form._id, phone: msg.from, status: "incomplete" }, { $set: { status: "complete" } });
          await sendWorkflowWhatsAppMessage(num.accessToken, num.phoneNumberId, msg.from, { message: form.completionMessage || "✅ Thank you!", stepType: "text" }, baseUrl);

          const workflow = await Workflow.findById(activeSession.workflowId);
          if (workflow && activeSession.currentStepId) {
            const step = workflow.steps[activeSession.currentStepId];
            if (step && step.nextStepId) {
              activeSession.formId = null; activeSession.formFieldIndex = 0; await activeSession.save();
              await processWorkflowStep(step.nextStepId, workflow.steps, workflow, num.accessToken, num.phoneNumberId, msg.from, num.userId.toString(), num.tenantId, baseUrl);
              return;
            }
          }
          await Session.deleteOne({ _id: activeSession._id });
          return;
        }
      }
    }

    let workflows = await Workflow.find({ userId: num.userId, wabaPhoneNumberId: num.phoneNumberId, active: true });
    if (workflows.length === 0) {
      const legacy = await Workflow.find({ userId: num.userId, $or: [{ wabaPhoneNumberId: null }, { wabaPhoneNumberId: { $exists: false } }], active: true });
      if (legacy.length > 0) { workflows = legacy; await Workflow.updateMany({ userId: num.userId, $or: [{ wabaPhoneNumberId: null }, { wabaPhoneNumberId: { $exists: false } }], active: true }, { $set: { wabaPhoneNumberId: num.phoneNumberId } }); }
    }
    if (workflows.length === 0) return;

    let matchedWorkflow: any = null; let matchedByButton = false;

    if (buttonPayload) {
      if (buttonPayload.startsWith("restart_form_")) {
        const formId = buttonPayload.replace("restart_form_", "");
        const formData = await Form.findById(formId);
        if (formData && formData.fields.length > 0) {
          await Session.findOneAndUpdate({ phone: msg.from, userId: num.userId }, { formId: formData._id, formFieldIndex: 0, updatedAt: new Date() }, { upsert: true, new: true });
          await FormResponse.findOneAndUpdate({ formId: formData._id, phone: msg.from, status: "incomplete" }, { $set: { userId: num.userId, data: {}, status: "incomplete" } }, { upsert: true, new: true });
          await sendWorkflowWhatsAppMessage(num.accessToken, num.phoneNumberId, msg.from, { message: `*${formData.name}*\n\n${formData.fields[0].label}`, stepType: "text" }, baseUrl);
          startFormInactivityTimer(msg.from, num.userId.toString(), formData._id.toString(), 0, formData.fields[0], formData, num.accessToken, num.phoneNumberId, baseUrl);
          return;
        }
      }
      
      if (activeSession && activeSession.workflowId && !activeSession.formId) {
        const wf = await Workflow.findById(activeSession.workflowId);
        if (wf && wf.active && wf.steps) {
          let clickedBtn = null;
          for (const id of Object.keys(wf.steps)) { 
            const step = wf.steps[id]; 
            const btn = step.buttons?.find((b: any) => b.id === buttonPayload) || step.buttons?.find((b: any) => b.label?.toLowerCase() === incomingText.toLowerCase()); 
            if (btn) { clickedBtn = btn; break; } 
          }
          if (clickedBtn) {
            if (clickedBtn.applyTagId) await applyTagToContact(msg.from, clickedBtn.applyTagId, num.userId.toString());
            if (clickedBtn.optInNodeId) await addOptOutNumber(msg.from, num.userId.toString(), num.tenantId);
            if (clickedBtn.nextStepId) {
              let nextStep = wf.steps[clickedBtn.nextStepId];
              while (nextStep && nextStep.stepType === "delay_node") { if (nextStep.delaySeconds > 0) await new Promise(r => setTimeout(r, nextStep.delaySeconds * 1000)); nextStep = nextStep.nextStepId ? wf.steps[nextStep.nextStepId] : null; }
              if (nextStep) {
                if (isActionStep(nextStep.stepType)) { await processWorkflowStep(nextStep.id, wf.steps, wf, num.accessToken, num.phoneNumberId, msg.from, num.userId.toString(), num.tenantId, baseUrl); return; }
                if (nextStep.stepType === "opt_in_node") { await addOptOutNumber(msg.from, num.userId.toString(), num.tenantId); return; } 
                else if (nextStep.stepType === "tag_node") { if (nextStep.selectedTag) await applyTagToContact(msg.from, nextStep.selectedTag, num.userId.toString()); return; }
                
                if (nextStep.stepType === "form_node" && nextStep.selectedForm) {
                  const formData = await Form.findById(nextStep.selectedForm);
                  if (formData && formData.fields.length > 0) {
                    activeSession.formId = formData._id; activeSession.formFieldIndex = 0; activeSession.currentStepId = nextStep.id; await activeSession.save();
                    await FormResponse.findOneAndUpdate({ formId: formData._id, phone: msg.from, status: "incomplete" }, { $set: { userId: num.userId, data: {}, status: "incomplete" } }, { upsert: true, new: true });
                    await sendWorkflowWhatsAppMessage(num.accessToken, num.phoneNumberId, msg.from, { message: `*${formData.name}*\n\n${formData.fields[0].label}`, stepType: "text" }, baseUrl);
                    startFormInactivityTimer(msg.from, num.userId.toString(), formData._id.toString(), 0, formData.fields[0], formData, num.accessToken, num.phoneNumberId, baseUrl);
                    return;
                  }
                }
        activeSession.currentStepId = nextStep.id;
        await activeSession.save();

        await sendWorkflowWhatsAppMessage(num.accessToken, num.phoneNumberId, msg.from, nextStep, baseUrl);

        await saveOutgoingWorkflowMessage(num.userId.toString(), msg.from, num.phoneNumberId, nextStep);

        startWorkflowInactivityTimer(
          msg.from,
          num.userId.toString(),
          wf._id.toString(),
          num.accessToken,
          num.phoneNumberId,
          baseUrl
        );

        return;
              } else { await Session.deleteOne({ _id: activeSession._id }); return; }
            } else { await Session.deleteOne({ _id: activeSession._id }); return; }
          } else { await Session.deleteOne({ _id: activeSession._id }); }
        } else { if (activeSession) await Session.deleteOne({ _id: activeSession._id }); }
      }
      for (const wf of workflows) { for (const id of Object.keys(wf.steps)) { const step = wf.steps[id]; const btn = step.buttons?.find((b: any) => b.id === buttonPayload || b.label?.toLowerCase() === incomingText.toLowerCase()); if (btn?.nextStepId) { matchedWorkflow = wf; matchedByButton = true; break; } } if (matchedByButton) break; }
    }

    if (!matchedWorkflow) {
      for (const wf of workflows) {
        const isMatch = wf.triggers.some((t: any) => { 
          const k = (t.keyword || "").trim(); 
          const m = (t.matchMode || "contains").toLowerCase(); 
          if (m === "exists") return true; 
          if (k === "*" || k === "") return true; 
          if (m === "exact") return incomingText.trim() === k; 
          return incomingText.toLowerCase().trim().includes(k.toLowerCase()); 
        });
        if (isMatch) { matchedWorkflow = wf; break; }
      }
    }
    if (!matchedWorkflow) return;

    const steps = matchedWorkflow.steps; 
    let currentStepId: string | null = null;
    
    if (matchedByButton && buttonPayload) {
      for (const id of Object.keys(steps)) { 
        const step = steps[id]; 
        const btn = step.buttons?.find((b: any) => b.id === buttonPayload || b.label?.toLowerCase() === incomingText.toLowerCase()); 
        if (btn?.nextStepId) { 
          currentStepId = btn.nextStepId; 
          if (btn.applyTagId) await applyTagToContact(msg.from, btn.applyTagId, num.userId.toString());
          if (btn.optInNodeId) await addOptOutNumber(msg.from, num.userId.toString(), num.tenantId); 
          break; 
        } 
      }
    } else { currentStepId = matchedWorkflow.rootStepId; }

    if (!currentStepId || !steps[currentStepId]) return;
    
    const rootStep = steps[currentStepId];

    if (rootStep?.triggerActions && rootStep.triggerActions.length > 0) {
      for (const action of rootStep.triggerActions) {
        if (action.type === "opt_in_node") await addOptOutNumber(msg.from, num.userId.toString(), num.tenantId);
        else if (action.type === "tag_node") {
          const tagStep = steps[action.stepId];
          if (tagStep?.selectedTag) await applyTagToContact(msg.from, tagStep.selectedTag, num.userId.toString());
        }
      }
    }

    if (rootStep.stepType === "opt_in_node") { await addOptOutNumber(msg.from, num.userId.toString(), num.tenantId); return; } 
    else if (rootStep.stepType === "tag_node") { if (rootStep.selectedTag) await applyTagToContact(msg.from, rootStep.selectedTag, num.userId.toString()); return; }

    await processWorkflowStep(currentStepId, steps, matchedWorkflow, num.accessToken, num.phoneNumberId, msg.from, num.userId.toString(), num.tenantId, baseUrl);
  } catch (err) { console.error("❌ [WORKFLOW] Error:", err); }
}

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
      await new Promise((r) => setTimeout(r, step.delaySeconds * 1000));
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
    return;
  }

  if (step.stepType === "tag_node") {
    if (step.selectedTag) {
      await applyTagToContact(customerNumber, step.selectedTag, userId);
    }
    return;
  }

  if (step.stepType === "form_node" && step.selectedForm) {
    const formData = await Form.findById(step.selectedForm);

    if (!formData || !formData.fields.length) return;

    if (formData.native) {
      const num: any = await findUserByPhoneNumberId(phoneNumberId);
      const sent = await sendWhatsAppForm(formData.toObject(), { userId, phoneNumberId, token: accessToken, wabaId: num?.wabaId || "" }, customerNumber.replace(/\D/g, ""), { limitUser: userId }).then(() => true, (e: any) => { console.error("[WORKFLOW] whatsapp form:", e?.message); return false; });
      if (sent) return;
    }

    await Session.findOneAndUpdate(
      { phone: customerNumber, userId },
      {
        formId: formData._id,
        formFieldIndex: 0,
        workflowId: matchedWorkflow._id,
        currentStepId: step.id,
        updatedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    await FormResponse.findOneAndUpdate(
      { formId: formData._id, phone: customerNumber, status: "incomplete" },
      { $set: { userId, data: {}, status: "incomplete" } },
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

    return;
  }

  if (step.stepType === "message") {
    await sendWorkflowWhatsAppMessage(
      accessToken,
      phoneNumberId,
      customerNumber,
      step,
      baseUrl
    );

    await saveOutgoingWorkflowMessage(userId, customerNumber, phoneNumberId, step);

    await Session.findOneAndUpdate(
      { phone: customerNumber, userId },
      {
        workflowId: matchedWorkflow._id,
        currentStepId: step.id,
        formId: null,
        formFieldIndex: 0,
        updatedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    startWorkflowInactivityTimer(
      customerNumber,
      userId,
      matchedWorkflow._id.toString(),
      accessToken,
      phoneNumberId,
      baseUrl
    );

    return;
  }

  if (step.stepType === "call_action" || step.stepType === "url_action") {
    await sendWorkflowWhatsAppMessage(
      accessToken,
      phoneNumberId,
      customerNumber,
      step,
      baseUrl
    );

    await saveOutgoingWorkflowMessage(userId, customerNumber, phoneNumberId, step);

    await Session.findOneAndUpdate(
      { phone: customerNumber, userId },
      {
        workflowId: matchedWorkflow._id,
        currentStepId: step.id,
        formId: null,
        formFieldIndex: 0,
        updatedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    startWorkflowInactivityTimer(
      customerNumber,
      userId,
      matchedWorkflow._id.toString(),
      accessToken,
      phoneNumberId,
      baseUrl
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

  await saveOutgoingWorkflowMessage(userId, customerNumber, phoneNumberId, step);

  await Session.findOneAndUpdate(
    { phone: customerNumber, userId },
    {
      workflowId: matchedWorkflow._id,
      currentStepId: step.id,
      updatedAt: new Date(),
    },
    { upsert: true, new: true }
  );

  startWorkflowInactivityTimer(customerNumber, userId, matchedWorkflow._id.toString(), accessToken, phoneNumberId, baseUrl);
}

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

      const data = await res.json();
      if (!res.ok) {
        console.error("❌ WhatsApp API ERROR:", JSON.stringify(data, null, 2));
      }
    } catch (err: any) {
      console.error("❌ Send failed:", err.message);
    }
  };

  const isSocialLink = (url?: string) =>
    url &&
    [
      "instagram.com",
      "facebook.com",
      "youtube.com",
      "tiktok.com",
      "linkedin.com",
      "twitter.com",
      "wa.me",
    ].some((d) => url.includes(d));

  if (step.stepType === "call_action" && step.phoneNumber) {
    let number = step.phoneNumber.replace(/[^\d+]/g, "");
    if (!number.startsWith("+")) number = "+" + number;

    const redirectUrl = `${baseUrl}/api/redirect-call?number=${encodeURIComponent(number)}`;

    const payload = {
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        header: {
          type: "text",
          text: step.urlLabel || "Call Now",
        },
        body: {
          text: step.message || "Tap below to call",
        },
        action: {
          name: "cta_url",
          parameters: {
            display_text: step.urlLabel || "Call",
            url: redirectUrl,
          },
        },
      },
    };

    return sendMessage(payload);
  }

  if (step.stepType === "url_action" && step.url) {
    let url = step.url.trim();
    if (!url.startsWith("http")) url = "https://" + url;

    const payload = {
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        header: {
          type: "text",
          text: step.urlLabel || "Open Link",
        },
        body: {
          text: step.message || "Tap below to continue",
        },
        action: {
          name: "cta_url",
          parameters: {
            display_text: step.urlLabel || "Open",
            url,
          },
        },
      },
    };

    return sendMessage(payload);
  }

  if (step.mediaType === "link" || isSocialLink(step.mediaUrl)) {
    const url = step.mediaUrl?.startsWith("http")
      ? step.mediaUrl
      : `https://${step.mediaUrl}`;
      
    let bodyText = step.message || "";

    if (bodyText && !bodyText.includes(url)) {
      bodyText = `${bodyText}\n\n${url}`;
    } else if (!bodyText) {
      bodyText = url;
    }

    return sendMessage({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: {
        body: bodyText,
        preview_url: true,
      },
    });
  }

  if (step.mediaUrl && ["image", "video", "document"].includes(step.mediaType)) {
    const mediaId = await uploadMediaToMetaFromUrl(phoneNumberId, accessToken, step.mediaUrl);
    if (mediaId) {
      const mediaPayload: any = {
        messaging_product: "whatsapp",
        to,
        type: step.mediaType,
      };
      if (step.mediaType === "image") {
        mediaPayload.image = { id: mediaId, caption: step.message || undefined };
      } else if (step.mediaType === "video") {
        mediaPayload.video = { id: mediaId, caption: step.message || undefined };
      } else {
        mediaPayload.document = { id: mediaId, caption: step.message || undefined, filename: step.mediaFilename || "Document" };
      }

      await sendMessage(mediaPayload);

      if (step.buttons?.length > 0) {
        const valid = step.buttons.filter((b: any) => b.label?.trim());
        if (valid.length > 0) {
          if (valid.length > 3) {
            return sendMessage({
              messaging_product: "whatsapp",
              to,
              type: "interactive",
              interactive: {
                type: "list",
                body: { text: step.message || "Select option" },
                action: {
                  button: step.listButtonText || "Options",
                  sections: [{ title: "Menu", rows: valid.slice(0, 10).map((b: any) => ({ id: b.id, title: b.label.substring(0, 24) })) }],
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
              body: { text: step.message || "" },
              action: {
                buttons: valid.slice(0, 3).map((b: any) => ({ type: "reply", reply: { id: b.id, title: b.label.substring(0, 20) } })),
              },
            },
          });
        }
      }
      return;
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
          body: { text: step.message || "Select option" },
          action: {
            button: step.listButtonText || "Options",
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
        body: { text: step.message || "" },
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
async function applyTagToContact(phoneNumber: string, tagId: string, userId: string) {
  try {
    const { default: Contact } = await import("@/models/Contact");
    const { default: Tag } = await import("@/models/Tag");
    const tag = await Tag.findById(tagId).lean();
    if (!tag) return;
    await Contact.findOneAndUpdate({ phone: phoneNumber, userId }, { $addToSet: { tags: tag.name } }, { upsert: true });
  } catch (err) { console.error("Failed to apply tag to contact:", err); }
}

async function addOptOutNumber(phoneNumber: string, userId: string, tenantId: string | null = null) {
  try {
    const { default: OptNumber } = await import("@/models/OptNumber");
    const existing = await OptNumber.findOne({ phoneNumber, userId });
    if (!existing) await OptNumber.create({ phoneNumber, userId, tenantId, createdBy: userId });
  } catch (err) { console.error("Failed to add opt-out number:", err); }
}

export async function POST(req: NextRequest) {
  try {
    await connectDB();
    
    const forwardedProto = req.headers.get('x-forwarded-proto') || (req.headers.get('host')?.includes('localhost') ? 'http' : 'https');
    const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const baseUrl = `${forwardedProto}://${forwardedHost}`;
    
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      const allNumbers = await getAllWhatsappNumbersFromDB();
      if (allNumbers.length === 0) return NextResponse.json({ success: true, pulled: 0 });
      await Promise.all(allNumbers.map((num) => forcePullMessages(num, baseUrl)));
      return NextResponse.json({ success: true, pulled: allNumbers.length });
    }

    const body = await req.json();
    if (!body?.entry) return NextResponse.json({ success: true });

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        try {
          if (await takePhoneApp(change, entry.id)) continue;
        } catch (e: any) {
          // Meta sends it again; old chats come only once
          console.error("[WEBHOOK] phone app:", e?.message);
          return NextResponse.json({ success: false }, { status: 500 });
        }
        if (change.field === "calls") { await handleCallWebhook(change.value).catch((e: any) => console.error("[WEBHOOK] calls:", e?.message)); continue; }
        if (change.field !== "messages") continue;
        const value = change.value; if (!value) continue;
        const phoneNumberId = value.metadata?.phone_number_id; if (!phoneNumberId) continue;
        
        const num = await findUserByPhoneNumberId(phoneNumberId); if (!num) continue;

        const contactInfo = value.contacts?.[0];
        if (contactInfo?.profile?.name && contactInfo?.wa_id) {
          try { 
            const { default: Contact } = await import("@/models/Contact"); 
            await Contact.findOneAndUpdate({ phone: contactInfo.wa_id, userId: num.userId }, { name: contactInfo.profile.name, phone: contactInfo.wa_id }, { upsert: true }); 
            await saveProfilePictureUrl(contactInfo.wa_id, num); // ADDED THIS ONE LINE
          } catch {}
        }

        for (const msg of value.messages || []) {
          // An emoji on a message; without one it was taken away
          if (msg.type === "reaction" && msg.reaction?.message_id)
            await Message.collection.updateMany({ whatsappMessageId: String(msg.reaction.message_id), whatsappPhoneNumberId: phoneNumberId }, { $set: { reactionIn: String(msg.reaction.emoji || "").slice(0, 16) } }).catch((e: any) => console.error("[WEBHOOK] reaction:", e?.message));
          if (msg.type === "reaction" || msg.type === "system") continue;
          if (msg.type === "edit" || msg.type === "revoke") {
            await changeMessage(msg, phoneNumberId).catch((e: any) => console.error("[WEBHOOK] change:", e?.message));
            continue;
          }
          const card = takeCard(msg);
          await processAndSaveMessage(msg, num);
          await saveCardTap(msg, card, [num.userId]).catch((e: any) => console.error("[WEBHOOK] card:", e?.message));
          await captureAdReferral(msg, num, contactInfo?.profile?.name || "");
          await shareChat([num as any], msg.from).catch((e: any) => console.error("[WEBHOOK] sharing:", e?.message));
          await pushChat([num as any], String(msg.from).replace(/\D/g, ""), { title: contactInfo?.profile?.name || `+${msg.from}`, body: parseMessage(msg).text || "New message" }).catch((e: any) => console.error("[WEBHOOK] push:", e?.message));
          const said = ["text", "button", "interactive"].includes(msg.type) ? parseMessage(msg).text : "";
          const done = await handleRatingReply(msg, [num as any])
            .then((yes) => yes || !!msg.interactive?.call_permission_reply || handleFormReply(msg, [num as any]).then(async (r) => { if (typeof r === "object") await goOnWith(r, num, msg.from, baseUrl); return !!r; }))
            .then((yes) => yes || handleQuoteReply(msg, [num as any]))
            .then((yes) => yes || (!!said && handleStopWord(msg.from, said, [num as any])))
            .then((yes) => yes || (!!said && handlePointsWord(msg.from, said, [num as any])))
            .catch((e: any) => { console.error("[WEBHOOK] words:", e?.message); return false; });
          if (!done) await executeWorkflowsForMessage(msg, num, baseUrl);
          await handleCampaignReply(msg, num); // ADDED THIS ONE LINE
        }

        // ==========================================================
        // ✅ STATUS UPDATES (delivered / read / sent / failed)
        // ==========================================================
        for (const statusObj of await takePaymentNews(value.statuses)) {
          const { id, status, recipient_id, errors } = statusObj;

          // 🔍 Temporary diagnostic log — remove once you've confirmed
          // these are landing correctly. If you NEVER see this line in
          // your PM2 logs for a campaign, Meta isn't calling your webhook
          // at all (check App Dashboard > Webhooks subscription/health).
          console.log(`[WEBHOOK STATUS] id=${id} status=${status} recipient=${recipient_id}`);

          if (status === "delivered" || status === "read") await Message.updateOne({ whatsappMessageId: id }, { $set: { status, error: null } });
          else if (status === "failed") await Message.updateOne({ whatsappMessageId: id }, { $set: { status, error: errors?.[0]?.message || "Failed" } });

          try {
            let errorText = null;
            if (status === "failed" || status === "invalid") {
              const raw = errors?.[0]?.message || "Failed to send";
              errorText = (raw.toLowerCase().includes("undeliverable") || raw.toLowerCase().includes("unsupported")) ? "Message not delivered to maintain a healthy ecosystem." : raw;
            }

            // 🚀 FIX (primary path): match by the exact WhatsApp message ID
            // that was saved on send (`sentWamid`). This is unambiguous —
            // no phone-format guessing, and can't accidentally touch a
            // different campaign that happens to share the same number.
            const campByWamid = await Campaign.findOne({ "reportData.sentWamid": id });

            if (campByWamid) {
              const idx = campByWamid.reportData.findIndex((item: any) => item.sentWamid === id);
              if (idx !== -1 && shouldUpdateStatus(campByWamid.reportData[idx].status, status)) {
                const updateSet: any = { "reportData.$.status": status, "reportData.$.error": errorText };
                // ADDED THESE 2 LINES FOR TIMES
                if (status === "delivered") updateSet["reportData.$.deliveredAt"] = new Date(parseInt(statusObj.timestamp) * 1000);
                if (status === "read") updateSet["reportData.$.readAt"] = new Date(parseInt(statusObj.timestamp) * 1000);
                
                await Campaign.updateOne(
                  { _id: campByWamid._id, "reportData.sentWamid": id },
                  { $set: updateSet }
                );
              }
            } else {
              // 🔙 FALLBACK: only for rows that predate sentWamid being
              // saved. Uses normalized (last-10-digit) phone matching
              // instead of brittle exact-string matching, so format
              // differences (+91, leading 0, spaces, etc.) still match.
              const normRecipient = normalizePhone(recipient_id);
              if (normRecipient) {
                const camps = await Campaign.find({ userId: num.userId, "reportData.sentWamid": { $exists: false } });
                for (const camp of camps) {
                  let touchedIdx = -1;
                  for (let i = 0; i < camp.reportData.length; i++) {
                    const item = camp.reportData[i];
                    if (normalizePhone(item.phone) === normRecipient && shouldUpdateStatus(item.status, status)) {
                      touchedIdx = i;
                      break;
                    }
                  }
                  if (touchedIdx !== -1) {
                    const updateSet: any = { [`reportData.${touchedIdx}.status`]: status, [`reportData.${touchedIdx}.error`]: errorText };
                    // ADDED THESE 2 LINES FOR TIMES
                    if (status === "delivered") updateSet[`reportData.${touchedIdx}.deliveredAt`] = new Date(parseInt(statusObj.timestamp) * 1000);
                    if (status === "read") updateSet[`reportData.${touchedIdx}.readAt`] = new Date(parseInt(statusObj.timestamp) * 1000);

                    await Campaign.updateOne(
                      { _id: camp._id },
                      { $set: updateSet }
                    );
                  }
                }
              }
            }
          } catch (campErr) { console.error("Failed to update campaign status:", campErr); }
        }
      }
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("❌ [WEBHOOK] Fatal Error:", error);
    return NextResponse.json({ success: true });
  }
}

// =========================
// NEW FUNCTIONS ADDED AT THE BOTTOM
// =========================
async function handleCampaignReply(msg: any, num: any) {
  try {
    const Campaign = (await import("@/models/Campaign")).default;
    const phone = msg.from;
    const text = msg?.text?.body || msg?.button?.text || msg?.interactive?.button_reply?.title || msg?.interactive?.list_reply?.title || "[Media/Non-text reply]";
    const replyTime = msg.timestamp ? new Date(parseInt(msg.timestamp) * 1000) : new Date();

    // Find all campaigns for this user that have this phone number in their reportData
    const campaigns = await Campaign.find({ userId: num.userId, "reportData.phone": { $exists: true } });
    
    for (const camp of campaigns) {
      let touchedIdx = -1;
      // Use normalizePhone to match the last 10 digits to avoid format issues (+91 vs 91)
      for (let i = 0; i < camp.reportData.length; i++) {
        if (normalizePhone(camp.reportData[i].phone) === normalizePhone(phone)) {
          touchedIdx = i;
          break;
        }
      }

      if (touchedIdx !== -1) {
        // Use explicit index updating (reportData.${touchedIdx}) to guarantee the push works
        await Campaign.updateOne(
          { _id: camp._id },
          {
            $set: {
              [`reportData.${touchedIdx}.status`]: "replied",
              [`reportData.${touchedIdx}.repliedAt`]: replyTime,
            },
            $push: {
              [`reportData.${touchedIdx}.replies`]: text,
              [`reportData.${touchedIdx}.replyTimes`]: replyTime,
            }
          }
        );
      }
    }
  } catch (err) {
    console.error("Campaign reply update error:", err);
  }
}

async function saveProfilePictureUrl(phone: string, num: any) {
  try {
    const { default: Contact } = await import("@/models/Contact");
    // Best-effort fetch of profile picture URL from Meta Graph API
    const res = await fetch(`https://graph.facebook.com/v21.0/${num.phoneNumberId}/contacts/${phone}`, {
      headers: { Authorization: `Bearer ${num.accessToken}` }
    });
    const data = await res.json();
    
    // Meta API sometimes returns the URL inside the profile object
    const profilePicUrl = data?.profile?.profile_picture_url || data?.profile?.url || null;
    
    if (profilePicUrl) {
      await Contact.findOneAndUpdate(
        { phone, userId: num.userId },
        { $set: { profilePicUrl } },
        { upsert: true }
      );
    }
  } catch (err) {
    // Silent fail, as profile pictures are often restricted by privacy settings
  }
}