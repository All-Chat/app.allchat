/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Webhook for Facebook Pages and Instagram (Messenger DMs, Instagram DMs, comments, Lead Ads).
 * In the Meta app, set this URL as the callback for the "Page" and "Instagram" webhook objects.
 * WhatsApp keeps its own webhook at /api/webhook.
 */
import { after } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { appMaySend, verifySignature } from "@/lib/meta-social";
import { isClientVerifyToken } from "@/lib/meta-app";
import { handleMessagingEvent } from "@/lib/meta-inbox";
import { answerSocialWithAi } from "@/lib/social-ai";
import { handleComment, runSocialWorkflows } from "@/lib/social-flow";
import { handleLeadgen } from "@/lib/meta-leads";

export const runtime = "nodejs";
export const maxDuration = 60;

const VERIFY_TOKEN = process.env.META_SOCIAL_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN || "";

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && ((VERIFY_TOKEN && p.get("hub.verify_token") === VERIFY_TOKEN) || isClientVerifyToken(p.get("hub.verify_token")))) {
    return new Response(p.get("hub.challenge") || "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

async function processPayload(body: any, appId: string) {
  await connectDB();
  const platform = body.object === "instagram" ? "instagram" : "facebook";
  for (const entry of body.entry || []) {
    const ownId = String(entry.id);
    if (!(await appMaySend(appId, ownId))) continue;
    for (const ev of entry.messaging || []) {
      try {
        const fresh = await handleMessagingEvent(platform, ownId, ev);
        // One person, one answer, also when the account is connected in two dashboards
        let done = false;
        for (const m of fresh) if ((done = await runSocialWorkflows(m.acc, m.conv, m))) break;
        if (!done && fresh.length) await answerSocialWithAi(fresh[0].acc, fresh[0].conv, fresh[0]);
      } catch (e: any) {
        console.error("[Meta webhook] message:", e?.message);
      }
    }
    for (const ch of entry.changes || []) {
      try {
        if (ch.field === "leadgen" && ch.value?.leadgen_id && (await appMaySend(appId, String(ch.value.page_id || ownId)))) await handleLeadgen(String(ch.value.page_id || ownId), String(ch.value.leadgen_id));
      } catch (e: any) {
        console.error("[Meta webhook] leadgen:", e?.message);
      }
      try {
        await handleComment(platform, ownId, String(ch.field), ch.value);
      } catch (e: any) {
        console.error("[Meta webhook] comment:", e?.message);
      }
    }
  }
}

export async function POST(req: Request) {
  const raw = await req.text();
  const appId = await verifySignature(raw, req.headers.get("x-hub-signature-256"));
  if (!appId) {
    console.warn("[Meta webhook] rejected: bad signature");
    return new Response("Invalid signature", { status: 401 });
  }
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (body.object !== "page" && body.object !== "instagram") return new Response("Ignored", { status: 200 });
  // Answer Meta at once (it retries slow webhooks), then do the work.
  after(() => processPayload(body, appId).catch((e) => console.error("[Meta webhook]", e?.message)));
  return new Response("EVENT_RECEIVED", { status: 200 });
}
