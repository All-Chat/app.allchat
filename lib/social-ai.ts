/* eslint-disable @typescript-eslint/no-explicit-any */
/** The AI Agent on Messenger and Instagram: answers what no workflow answered. */
import Agent from "@/models/Agent";
import SocialConversation from "@/models/SocialConversation";
import SocialMessage from "@/models/SocialMessage";
import { agentReply, aiReady } from "@/lib/ai";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { sendReply } from "@/lib/meta-inbox";
import { socialVoiceText } from "@/lib/voice-notes";

const paused = async (id: unknown) => !!(await SocialConversation.exists({ _id: id, aiPaused: true }));

export async function answerSocialWithAi(acc: any, conv: any, msg: { text: string; messageId: unknown; attachments: { type: string; url: string }[] }) {
  const userId = String(acc.userId);
  const agent: any = await Agent.findOne({ userId, active: true, [`channels.${acc.platform}`]: true }).lean();
  if (!agent || (await paused(conv._id))) return;
  // No tokens left: the AI is silent
  if (!(await aiReady(userId))) return;
  if (!(await checkLimit(userId, "aiSocialReplies")).allowed) return;

  let text = msg.text.trim();
  const voice = !text && agent.voiceNotes ? msg.attachments.find((a) => a.type === "audio" && a.url) : null;
  if (voice) {
    text = await socialVoiceText(userId, voice.url);
    if (text) await SocialMessage.updateOne({ _id: msg.messageId }, { $set: { text: `🎤 ${text}` } });
  }
  if (!text && !voice) return;
  let answer: string | null = null;
  try {
    if (text) answer = await agentReply(userId, agent, text);
  } catch (e: any) {
    if (e?.status === 402) return; // the tokens finished just now
    console.error("[social AI]", e?.message);
  }
  const reply = String(answer || agent.fallbackMessage || "").trim();
  // It may have been paused while the AI was writing
  if (!reply || (await paused(conv._id))) return;
  await sendReply(String(conv._id), userId, reply.slice(0, acc.platform === "instagram" ? 1000 : 2000), { id: "ai", name: "AI Agent" }, undefined, { keepUnread: true });
  incrementUsage(userId, "aiSocialReplies").catch(() => {});
}
