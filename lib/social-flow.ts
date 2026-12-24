/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs Workflows on Facebook and Instagram. Two ways to start one:
 *  - a comment on a post: the person gets a private message (and, if wanted, an answer under the comment)
 *  - a message to the Page or Instagram account
 *
 * Meta's rule: a comment allows exactly ONE private message. Everything after it waits until the person answers;
 * the waiting step is kept in SocialConversation.flow.
 */
import Workflow from "@/models/Workflow";
import SocialConversation from "@/models/SocialConversation";
import SocialMessage from "@/models/SocialMessage";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import { Cache } from "@/lib/queue";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { accountToken, graph } from "@/lib/meta-social";
import { conversationWith, previewOf, STANDARD_WINDOW_MS } from "@/lib/meta-inbox";
import { getScopeUserIds } from "@/lib/segments";
import { socialChannelId, type SocialPlatform } from "@/lib/social-channel";
import { exitTargets, runActionStep, textTest } from "@/lib/workflow-actions";

const MAX_STEPS = 25;
const DAY = 24 * 3600_000;
const FLOW_DAYS = 7;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Comment = { id: string; postIds: string[]; text: string; fromId: string; name: string };
type Run = {
  acc: any;
  /** Missing until the first private message told us who the person is */
  conv: any | null;
  /** Set while the one message a comment allows was not sent yet */
  commentId: string | null;
  name: string;
  /** What the person wrote last */
  text: string;
};

const labels = (step: any): any[] => (step.buttons || []).filter((b: any) => b?.label?.trim());
const isOpen = (conv: any) => !!conv?.lastInboundAt && Date.now() - new Date(conv.lastInboundAt).getTime() < STANDARD_WINDOW_MS - 60_000;
const webUrl = (u: string) => (/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);

/** Active workflows of this account's team for its channel. */
async function workflowsOf(acc: any, triggerType: "message" | "comment"): Promise<any[]> {
  const all: any[] = await Workflow.find({ wabaPhoneNumberId: socialChannelId(acc.platform, acc.accountId), active: true }).lean();
  const right = all.filter((w) => (w.triggerType || "message") === triggerType && w.rootStepId && w.steps?.[w.rootStepId]);
  if (!right.length) return [];
  const team = new Set((await getScopeUserIds(String(acc.userId))).map(String));
  return right.filter((w) => team.has(String(w.userId)));
}

const anyText = (w: any) => (w.triggers || []).some((t: any) => !String(t.keyword || "").trim() || t.keyword === "*");

export function keywordMatch(w: any, text: string) {
  const said = text.trim().toLowerCase();
  return (w.triggers || []).some((t: any) => {
    const k = String(t.keyword || "").trim().toLowerCase();
    if (!k || k === "*") return true;
    return t.matchMode === "exact" ? said === k : said.includes(k);
  });
}

/** The workflow for a comment: one for this very post wins over "every post", a keyword wins over "any comment". */
export function pickForComment(list: any[], c: Pick<Comment, "postIds" | "text">) {
  const score = (w: any) => (w.comment?.posts?.length ? 2 : 0) + (anyText(w) ? 0 : 1);
  return list
    .filter((w) => (!w.comment?.posts?.length || w.comment.posts.some((p: any) => c.postIds.includes(String(p.id)))) && keywordMatch(w, c.text))
    .sort((a, b) => score(b) - score(a))[0];
}

// ------------------------------ Sending ------------------------------

/** The ways to send a step, the nicest first: if Meta refuses one, the next is tried. */
export function messagesFor(step: any, platform: SocialPlatform, fill: (t: string) => string): { message: any; text: string }[] {
  let text = fill(String(step.message || "")).trim();
  const buttons = labels(step);
  if (step.stepType === "call_action" && step.phoneNumber) text = `${text ? `${text}\n\n` : ""}📞 ${step.urlLabel || "Call us"}: ${step.phoneNumber}`;
  const max = platform === "instagram" ? 1000 : 2000;

  if (step.stepType === "url_action" && step.url) {
    const url = webUrl(step.url);
    const plain = `${text ? `${text}\n\n` : ""}${url}`;
    return [
      { text: plain, message: { attachment: { type: "template", payload: { template_type: "button", text: (text || step.urlLabel || "Open").slice(0, 640), buttons: [{ type: "web_url", url, title: String(step.urlLabel || "Open").slice(0, 20) }] } } } },
      { text: plain, message: { text: plain.slice(0, max) } },
    ];
  }
  if (!text && !buttons.length) return [];
  text = text || "Choose an option:";
  if (!buttons.length) return [{ text, message: { text: text.slice(0, max) } }];

  const payload = (b: any) => `wf:${step.id}:${b.id}`;
  const typed = `${text}\n\nReply with:\n${buttons.map((b) => `• ${b.label.trim()}`).join("\n")}`;
  const quick = { text, message: { text: text.slice(0, max), quick_replies: buttons.slice(0, 13).map((b) => ({ content_type: "text", title: b.label.trim().slice(0, 20), payload: payload(b) })) } };
  const card = { text, message: { attachment: { type: "template", payload: { template_type: "button", text: text.slice(0, 640), buttons: buttons.map((b) => ({ type: "postback", title: b.label.trim().slice(0, 20), payload: payload(b) })) } } } };
  // Instagram tells us about quick replies, not about taps on card buttons
  return [...(platform === "facebook" && buttons.length <= 3 && text.length <= 640 ? [card] : []), quick, { text: typed, message: { text: typed.slice(0, max) } }];
}

async function post(run: Run, message: any) {
  const recipient = run.commentId ? { comment_id: run.commentId } : { id: run.conv.participantId };
  return graph(`/${run.acc.pageId}/messages`, { token: accountToken(run.acc), method: "POST", body: { recipient, message, ...(run.commentId ? {} : { messaging_type: "RESPONSE" }) } });
}

/** Sends the first version Meta accepts and saves it in the Social Inbox. */
async function send(run: Run, wf: any, options: { message: any; text: string; attachments?: any[] }[]) {
  let error: any = null;
  for (const o of options) {
    let r: any;
    try {
      r = await post(run, o.message);
    } catch (e) {
      error = e;
      continue;
    }
    incrementUsage(String(run.acc.userId), "commentWorkflows").catch(() => {});
    if (run.commentId) {
      run.commentId = null;
      const id = String(r.recipient_id || "");
      if (id) run.conv = await conversationWith(run.acc, id, run.name);
    }
    if (!run.conv) return;
    await SocialMessage.create({
      userId: run.conv.userId, conversationId: String(run.conv._id), platform: run.acc.platform, accountId: run.acc.accountId, participantId: run.conv.participantId,
      direction: "out", text: o.text, attachments: o.attachments || [], mid: r.message_id || null, status: "sent", sentBy: "workflow",
      sentByName: `Workflow · ${wf.name || "Workflow"}`.slice(0, 80), timestamp: new Date(),
    }).catch((e: any) => {
      if (e?.code !== 11000) throw e; // Meta's copy of it was quicker
    });
    await SocialConversation.updateOne({ _id: run.conv._id }, { $set: { lastMessage: previewOf(o.text, o.attachments || []), lastDirection: "out", lastMessageAt: new Date() } });
    return;
  }
  if (error) throw error;
}

/** Media that Meta can open. A plain number is a file in WhatsApp's own library, which Facebook and Instagram can't use. */
function mediaOf(step: any) {
  const url = String(step.mediaUrl || "").trim();
  if (!url || /^\d+$/.test(url) || url === "UPLOADING...") return null;
  return { type: String(step.mediaType || "link"), url: webUrl(url) };
}

async function sendStep(run: Run, wf: any, step: any) {
  const fill = (t: string) => t.replace(/\{\{\s*name\s*\}\}/gi, run.name || "there").replace(/\{\{\s*message\s*\}\}/gi, run.text);
  const media = mediaOf(step);
  let shown = step;
  if (media) {
    const withLink = { ...step, message: `${step.message ? `${step.message}\n\n` : ""}${media.url}` };
    // Only one message is allowed after a comment, so the file goes in as a link
    if (media.type === "link" || run.commentId) shown = withLink;
    else
      try {
        const type = media.type === "document" ? "file" : media.type;
        await send(run, wf, [{ message: { attachment: { type, payload: { url: media.url } } }, text: "", attachments: [{ type, url: media.url }] }]);
      } catch {
        shown = withLink;
      }
  }
  const options = messagesFor(shown, run.acc.platform, fill);
  if (options.length) await send(run, wf, options);
}

// ------------------------------ Walking the flow ------------------------------

const isMessage = (s: any) => ["url_action", "call_action"].includes(s.stepType) || ((!s.stepType || s.stepType === "message") && (s.message || s.mediaUrl || labels(s).length));

function condition(step: any, run: Run) {
  const rules: any[] = step.config?.rules || [];
  // Tags, contact fields and lead stages belong to phone contacts: here they never match
  const ok = (r: any) => (r.field === "message" ? textTest(run.text, r.op, r.value || "") : r.field === "name" ? textTest(run.name, r.op, r.value || "") : false);
  return rules.length > 0 && (step.config?.match === "any" ? rules.some(ok) : rules.every(ok)) ? "yes" : "no";
}

async function runFrom(run: Run, workflow: any, start: string | null) {
  let wf = workflow;
  let id: string | null = start;
  const remember = async (stepId: string, resume: string | null) => {
    if (run.conv) await SocialConversation.updateOne({ _id: run.conv._id }, { $set: { flow: { workflowId: String(wf._id), stepId, resume, at: new Date() } } });
  };
  let last = "";
  for (let n = 0; id && n < MAX_STEPS; n++) {
    const steps: Record<string, any> = wf.steps || {};
    const step: any = steps[id];
    if (!step) return;
    const exit = (handle: string): string | null => exitTargets(step, steps, handle).find((x) => !["tag_node", "opt_in_node", "remove_tag_node"].includes(steps[x]?.stepType)) || null;

    if (isMessage(step)) {
      // The one message was used: wait for an answer before sending more
      if (!run.commentId && !isOpen(run.conv)) return remember(last || step.id, step.id);
      await sendStep(run, wf, step);
      last = step.id;
      await remember(step.id, null);
      if (labels(step).some((b) => b.nextStepId)) return;
      id = step.nextStepId || null;
    } else if (step.stepType === "delay_node") {
      await sleep(Math.min(60, Math.max(0, Number(step.delaySeconds) || 0)) * 1000);
      id = step.nextStepId || null;
    } else if (step.stepType === "condition_node") {
      id = exit(condition(step, run));
    } else if (step.stepType === "business_hours_node" || step.stepType === "split_node") {
      const r: any = await runActionStep(step, { userId: String(run.acc.userId), tenantId: null, accessToken: "", phoneNumberId: "", phone: run.conv?.participantId || run.commentId || "", workflow: wf });
      id = r?.handle ? exit(r.handle) : null;
    } else if (step.stepType === "goto_node") {
      const cfg = step.config || {};
      if (cfg.mode === "workflow") {
        const other: any = /^[a-f\d]{24}$/i.test(String(cfg.workflowId || "")) ? await Workflow.findOne({ _id: cfg.workflowId, userId: wf.userId, wabaPhoneNumberId: wf.wabaPhoneNumberId, active: true }).lean() : null;
        if (!other) return;
        wf = other;
        id = other.rootStepId;
      } else id = cfg.stepId && cfg.stepId !== step.id ? cfg.stepId : null;
    } else {
      // Needs a phone number: skipped
      id = step.nextStepId || exit("next") || exit("success");
    }
  }
}

/** Runs it and keeps on the workflow how it went, so the owner can see a problem. */
async function runAndNote(run: Run, wf: any, start: string | null): Promise<boolean> {
  try {
    await runFrom(run, wf, start);
    await Workflow.updateOne({ _id: wf._id }, { $inc: { "social.runs": 1 }, $set: { "social.lastAt": new Date(), "social.lastError": "" } });
    return true;
  } catch (e: any) {
    console.error(`[social workflow] ${wf.name}:`, e?.message);
    await Workflow.updateOne({ _id: wf._id }, { $set: { "social.lastAt": new Date(), "social.lastError": String(e?.message || "Could not be sent").slice(0, 300) } });
    return false;
  }
}

const once = async (key: string, days: number) => {
  try {
    await Cache.create({ key, value: "1", expireAt: new Date(Date.now() + days * DAY) });
    return true;
  } catch (e: any) {
    if (e?.code === 11000) return false;
    throw e;
  }
};

// ------------------------------ Comments ------------------------------

/** Reads a comment out of a Facebook ("feed") or Instagram ("comments") event. Null when it isn't one from another person. */
export function readComment(platform: SocialPlatform, ownId: string, field: string, v: any): Comment | null {
  if (!v) return null;
  if (platform === "facebook") {
    if (field !== "feed" || v.item !== "comment" || v.verb !== "add" || !v.comment_id || String(v.from?.id || "") === ownId) return null;
    return { id: String(v.comment_id), postIds: [String(v.post_id || "")], text: String(v.message || ""), fromId: String(v.from?.id || ""), name: String(v.from?.name || "").split(" ")[0] };
  }
  if (field !== "comments" || !v.id || String(v.from?.id || "") === ownId) return null;
  return {
    id: String(v.id),
    postIds: [v.media?.id, v.media?.original_media_id].filter(Boolean).map(String),
    text: String(v.text || ""),
    fromId: String(v.from?.id || ""),
    name: v.from?.username ? `@${v.from.username}` : "",
  };
}

export async function handleComment(platform: SocialPlatform, ownId: string, field: string, value: any) {
  const c = readComment(platform, ownId, field, value);
  if (!c) return;
  for (const acc of await MetaSocialAccount.find({ platform, accountId: ownId, enabled: true })) {
    if (platform === "instagram" && acc.username && c.name.toLowerCase() === `@${acc.username.toLowerCase()}`) return; // our own answer
    const wf = pickForComment(await workflowsOf(acc, "comment"), c);
    if (!wf) continue;
    if (!(await checkLimit(String(acc.userId), "commentWorkflows")).allowed) continue;
    // Meta repeats events, and allows one private message for a comment
    if (!(await once(`comment:${c.id}`, 10))) return;
    if (wf.comment?.oncePerPerson !== false && c.fromId && !(await once(`comment-person:${wf._id}:${c.postIds[0]}:${c.fromId}`, 30))) return;

    const sent = await runAndNote({ acc, conv: null, commentId: c.id, name: c.name, text: c.text }, wf, wf.rootStepId);
    const replies = (wf.comment?.replies || []).filter((r: string) => r.trim());
    // "Check your messages" would be wrong when the message could not be sent
    if (sent && replies.length) {
      const message = replies[Math.floor(Math.random() * replies.length)].replace(/\{\{\s*name\s*\}\}/gi, c.name || "").trim();
      try {
        await graph(platform === "instagram" ? `/${c.id}/replies` : `/${c.id}/comments`, { token: accountToken(acc), method: "POST", body: { message } });
        incrementUsage(String(acc.userId), "commentWorkflows").catch(() => {});
      } catch (e: any) {
        await Workflow.updateOne({ _id: wf._id }, { $set: { "social.lastError": `The private message was sent, but not the answer under the comment: ${String(e?.message).slice(0, 200)}` } });
      }
    }
    return;
  }
}

// ------------------------------ Messages ------------------------------

/** A new message or button tap. True when a workflow answered it. */
export async function runSocialWorkflows(acc: any, conv: any, input: { text: string; payload?: string }): Promise<boolean> {
  const text = input.text.trim();
  const run: Run = { acc, conv, commentId: null, name: String(conv.participantName || "").split(" ")[0], text };
  if (!(await checkLimit(String(acc.userId), "commentWorkflows")).allowed) return false;
  const channel = socialChannelId(acc.platform, acc.accountId);

  const flow = conv.flow;
  if (flow?.workflowId && Date.now() - new Date(flow.at).getTime() < FLOW_DAYS * DAY) {
    const wf: any = await Workflow.findOne({ _id: flow.workflowId, wabaPhoneNumberId: channel, active: true }).lean();
    if (wf) {
      const [, stepId, buttonId] = input.payload?.startsWith("wf:") ? input.payload.split(":") : [];
      const button = buttonId
        ? wf.steps?.[stepId]?.buttons?.find((b: any) => b.id === buttonId)
        : labels(wf.steps?.[flow.stepId] || {}).find((b) => b.label.trim().toLowerCase() === text.toLowerCase());
      if (button?.nextStepId) return runAndNote(run, wf, button.nextStepId);
      if (flow.resume) return runAndNote(run, wf, flow.resume);
    }
  }
  if (!text) return false;
  const found = (await workflowsOf(acc, "message")).filter((w) => keywordMatch(w, text)).sort((a, b) => Number(anyText(a)) - Number(anyText(b)))[0];
  return found ? runAndNote(run, found, found.rootStepId) : false;
}
