/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs Workflows (the same flows built in Automation → Workflows) on Telegram.
 *
 * A workflow is linked to a Telegram bot by `wabaPhoneNumberId = "tg:<botId>"`.
 * Supported steps: messages, photos / videos / files, buttons (Telegram inline
 * buttons), link buttons, call buttons (sent as text), delays, and Go To steps.
 * Steps that need a phone number (tags, forms, templates, sheets…) are skipped.
 */
import Workflow from "@/models/Workflow";
import { TelegramChat, TelegramMessage } from "@/models/Telegram";
import { tg, botToken, preview, publicBase } from "@/lib/telegram";

export const telegramChannelId = (botId: string) => `tg:${botId}`;
export const isTelegramChannel = (id?: string | null) => !!id && id.startsWith("tg:");

/** Step types that work on Telegram (everything else is skipped, then the flow moves on if it can). */
export const TG_SUPPORTED_STEPS = ["message", "text", "image", "video", "document", "buttons", "list", "url_action", "call_action", "delay_node", "goto_node"];

const MAX_STEPS = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function absUrl(u: string) {
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  return `${publicBase()}${u.startsWith("/") ? "" : "/"}${u}`;
}

/** Telegram inline buttons carry at most 64 bytes of data. */
const cb = (stepId: string, btnId: string) => `wf:${stepId}:${btnId}`.slice(0, 64);

async function record(bot: any, chat: any, text: string, wfName: string, kind = "text") {
  await TelegramMessage.create({
    userId: bot.userId,
    chat: chat._id,
    direction: "out",
    kind,
    text,
    status: "sent",
    sentByName: `Workflow · ${wfName}`.slice(0, 80),
  });
  await TelegramChat.updateOne({ _id: chat._id }, { $set: { lastMessageAt: new Date(), lastText: preview(kind, text), lastDirection: "out" } });
}

/** Send one workflow step as a Telegram message. */
async function sendStep(bot: any, chat: any, step: any, wfName: string) {
  const token = botToken(bot);
  const chat_id = chat.chatId;
  const text = String(step.message || "").slice(0, 4096);
  const buttons = (step.buttons || []).filter((b: any) => b?.label?.trim());

  let reply_markup: any;
  if (step.stepType === "url_action" && step.url) {
    const url = /^https?:\/\//i.test(step.url.trim()) ? step.url.trim() : `https://${step.url.trim()}`;
    reply_markup = { inline_keyboard: [[{ text: (step.urlLabel || "Open").slice(0, 60), url }]] };
  } else if (buttons.length) {
    // One button per row reads best on phones
    reply_markup = { inline_keyboard: buttons.slice(0, 20).map((b: any) => [{ text: String(b.label).slice(0, 60), callback_data: cb(step.id, b.id) }]) };
  }

  const callText = step.stepType === "call_action" && step.phoneNumber ? `${text ? `${text}\n\n` : ""}📞 ${step.urlLabel || "Call us"}: ${step.phoneNumber}` : "";
  const body = callText || text;

  const media = step.mediaUrl && ["image", "video", "document"].includes(step.mediaType) ? absUrl(step.mediaUrl) : "";
  if (media) {
    const method = step.mediaType === "image" ? "sendPhoto" : step.mediaType === "video" ? "sendVideo" : "sendDocument";
    const field = step.mediaType === "image" ? "photo" : step.mediaType === "video" ? "video" : "document";
    try {
      await tg(token, method, { chat_id, [field]: media, caption: body.slice(0, 1024) || undefined, reply_markup });
      await record(bot, chat, body, wfName, step.mediaType === "image" ? "photo" : step.mediaType);
      return;
    } catch {
      /* the file couldn't be fetched by Telegram: fall back to text with the link */
    }
  }
  const finalText = body || (media ? media : buttons.length ? "Choose an option:" : "");
  if (!finalText) return;
  await tg(token, "sendMessage", { chat_id, text: media && body ? `${body}\n\n${media}` : finalText, reply_markup, disable_web_page_preview: !!reply_markup });
  await record(bot, chat, finalText, wfName);
}

/** Walk the flow from a step: send it, then follow `nextStepId` until a step waits for a button tap. */
async function runFrom(bot: any, chat: any, wf: any, stepId: string) {
  let wfDoc = wf;
  let id: string | null = stepId;
  for (let n = 0; id && n < MAX_STEPS; n++) {
    const steps: Record<string, any> = wfDoc.steps || {};
    const step: any = steps[id];
    if (!step) return;

    if (step.stepType === "delay_node") {
      await sleep(Math.min(60, Math.max(0, Number(step.delaySeconds) || 0)) * 1000);
      id = step.nextStepId || null;
      continue;
    }
    if (step.stepType === "goto_node") {
      const cfg = step.config || {};
      if (cfg.mode === "workflow") {
        if (!cfg.workflowId || !/^[a-f0-9]{24}$/i.test(String(cfg.workflowId))) return;
        const other: any = await Workflow.findOne({ _id: cfg.workflowId, wabaPhoneNumberId: telegramChannelId(bot.botId), active: true }).lean();
        if (!other?.rootStepId) return;
        wfDoc = other;
        id = other.rootStepId;
      } else id = cfg.stepId && cfg.stepId !== step.id ? cfg.stepId : null;
      continue;
    }
    const isMessage = step.message || step.mediaUrl || step.buttons?.length || ["url_action", "call_action"].includes(step.stepType);
    if (isMessage && (!step.stepType || TG_SUPPORTED_STEPS.includes(step.stepType) || !String(step.stepType).endsWith("_node"))) {
      await sendStep(bot, chat, step, wfDoc.name || "Workflow");
      await TelegramChat.updateOne({ _id: chat._id }, { $set: { flow: { workflowId: String(wfDoc._id), stepId: step.id, at: new Date() } } });
      // A step with buttons waits for the tap
      if ((step.buttons || []).some((b: any) => b?.label?.trim() && b.nextStepId)) return;
      id = step.nextStepId || null;
      continue;
    }
    // Phone-only steps (tags, forms, templates, sheets, …): skip and carry on when there is a plain next step
    id = step.nextStepId || null;
  }
}

function keywordMatch(wf: any, text: string) {
  const incoming = text.trim().toLowerCase().replace(/^\/start\s*/, "") || text.trim().toLowerCase();
  return (wf.triggers || []).some((t: any) => {
    const k = String(t.keyword || "").trim().toLowerCase();
    const m = String(t.matchMode || "contains").toLowerCase();
    if (m === "exists" || k === "*" || k === "") return true;
    if (m === "exact") return incoming === k || text.trim().toLowerCase() === k;
    return incoming.includes(k) || text.trim().toLowerCase().includes(k);
  });
}

/**
 * Handle an incoming Telegram text or button tap with workflows.
 * Returns true when a workflow answered (so the auto-welcome is skipped).
 */
export async function runTelegramWorkflows(bot: any, chat: any, input: { text?: string; callback?: string }): Promise<boolean> {
  const channel = telegramChannelId(bot.botId);

  // Button tap: "wf:<stepId>:<buttonId>"
  if (input.callback?.startsWith("wf:")) {
    const [, stepId, btnId] = input.callback.split(":");
    const flow = (chat as any).flow;
    const candidates = flow?.workflowId
      ? await Workflow.find({ _id: flow.workflowId, wabaPhoneNumberId: channel, active: true }).lean()
      : await Workflow.find({ wabaPhoneNumberId: channel, active: true }).lean();
    for (const wf of candidates as any[]) {
      const btn = wf.steps?.[stepId]?.buttons?.find((b: any) => String(b.id).startsWith(btnId) || b.id === btnId);
      if (btn?.nextStepId) {
        await runFrom(bot, chat, wf, btn.nextStepId);
        return true;
      }
    }
    return false;
  }

  const text = String(input.text || "").trim();
  if (!text) return false;

  // Typed the label of a button from the last step
  const flow = (chat as any).flow;
  if (flow?.workflowId && flow.at && Date.now() - new Date(flow.at).getTime() < 24 * 3600 * 1000) {
    const wf: any = await Workflow.findOne({ _id: flow.workflowId, wabaPhoneNumberId: channel, active: true }).lean();
    const btn = wf?.steps?.[flow.stepId]?.buttons?.find((b: any) => String(b.label || "").trim().toLowerCase() === text.toLowerCase());
    if (btn?.nextStepId) {
      await runFrom(bot, chat, wf, btn.nextStepId);
      return true;
    }
  }

  const workflows: any[] = await Workflow.find({ wabaPhoneNumberId: channel, active: true }).lean();
  // Exact / specific keywords first, "any message" last
  const ordered = [...workflows].sort((a, b) => {
    const anyA = (a.triggers || []).some((t: any) => !t.keyword || t.keyword === "*" || t.matchMode === "exists");
    const anyB = (b.triggers || []).some((t: any) => !t.keyword || t.keyword === "*" || t.matchMode === "exists");
    return Number(anyA) - Number(anyB);
  });
  const wf = ordered.find((w) => keywordMatch(w, text));
  if (!wf || !wf.rootStepId) return false;
  await runFrom(bot, chat, wf, wf.rootStepId);
  return true;
}
