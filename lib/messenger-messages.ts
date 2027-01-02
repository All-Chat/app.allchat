/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Messenger messages outside the normal 24 hours:
 *  - Offers: paid, only to people who tapped "Get messages" on a request of the Page (Meta's Marketing Messages).
 *  - Updates: free of advertising (order, appointment), made from a template Meta approved (Utility Messages).
 */
import { connectDB } from "@/lib/mongodb";
import { handOver } from "@/lib/work/hand-over";
import { adContext } from "@/app/api/meta/ads/_shared";
import { accountToken, countUsage, getAccount, graph, graphAll, MetaError, withPermission } from "@/lib/meta-social";
import MessengerOffer from "@/models/MessengerOffer";
import SocialConversation from "@/models/SocialConversation";
import SocialMessage from "@/models/SocialMessage";

export const OFFERS = "marketing_messages_messenger";
export const UPDATES = "pages_utility_messaging";

/** Meta gives at most 10,000 when it leaves out double people. */
export const MAX_PEOPLE = 10000;
const PER_JOB = 100;
const TOGETHER = 5;
const GIVE_UP_MS = 60 * 60 * 1000;

export async function subscribers(pageId: string, pageToken: string): Promise<string[]> {
  const rows = await withPermission(OFFERS, () =>
    graphAll<any>(`/${pageId}/notification_message_tokens`, { token: pageToken, params: { limit: 1000, do_not_return_duplicates: true } }, MAX_PEOPLE),
  );
  return [...new Set(rows.map((r) => String(r.notification_messages_token || "")).filter(Boolean))];
}

// What Meta's error numbers mean for the rest of the list
const NOT_READY = new Set([2300012, 2300041]);
const ONLY_THIS_PERSON = new Set([2300004, 2300005, 2300032, 2300034, 2300035, 2300036, 2300037, 2300042, 2300043, 2300044, 2300052]);
const TOO_FAST = new Set([4, 17, 32, 613, 80004]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends the next part of an offer, then puts itself back in the line, so posts don't wait behind a long list. */
export async function sendOffer(offerId: string, pauseMs = 15000) {
  await connectDB();
  const offer = await MessengerOffer.findOne({ _id: offerId, status: "sending" }).select("+tried").lean();
  if (!offer) return;
  const end = (status: "done" | "stopped", note = "") => MessengerOffer.updateOne({ _id: offer._id, status: "sending" }, { $set: { status, note } });
  const again = () => handOver("social", "offer", { offerId }, `offer:${offerId}`);

  try {
    const page = await getAccount(offer.userId, offer.pageId);
    const { token, account } = await adContext(offer.userId, offer.adAccountId);
    const tried = new Set(offer.tried);
    const left = (await subscribers(offer.pageId, accountToken(page))).filter((t) => !tried.has(t)).slice(0, Math.max(0, offer.total - tried.size));
    const message = {
      attachment: {
        type: "template",
        payload: {
          template_type: "generic",
          elements: [
            {
              title: offer.title,
              subtitle: offer.text || undefined,
              image_url: offer.imageUrl || undefined,
              buttons: [{ type: "web_url", url: offer.url, title: offer.buttonText }],
            },
          ],
        },
      },
    };

    const part = left.slice(0, PER_JOB);
    for (let i = 0; i < part.length; i += TOGETHER) {
      if (!(await MessengerOffer.exists({ _id: offer._id, status: "sending" }))) return; // somebody pressed Stop
      const group = part.slice(i, i + TOGETHER);
      // Written down before sending: after a restart nobody gets (and nobody pays for) a second one
      await MessengerOffer.updateOne({ _id: offer._id }, { $addToSet: { tried: { $each: group } } });
      const results = await Promise.all(
        group.map(async (subscription_token) => {
          try {
            await graph(`/${account.id}/messages`, { token, method: "POST", body: { message_id: offer.campaignId, messenger_delivery_data: { subscription_token }, message } });
            return { t: subscription_token, error: null };
          } catch (e: any) {
            return { t: subscription_token, error: e };
          }
        }),
      );
      const code = (r: any) => Number(r.error?.code);
      // Meta gives its own number as code or as subcode
      const is = (r: any, set: Set<number>) => !!r.error && (set.has(code(r)) || set.has(Number(r.error?.subcode)));
      const sent = results.filter((r) => !r.error).length;
      const skipped = results.filter((r) => is(r, ONLY_THIS_PERSON)).length;
      if (sent || skipped) await MessengerOffer.updateOne({ _id: offer._id }, { $inc: { sent, skipped } });
      if (sent) await countUsage(offer.userId, "messengerOffers", sent);

      const later = results.filter((r) => is(r, NOT_READY) || is(r, TOO_FAST));
      const fatal = results.find((r) => r.error && !is(r, ONLY_THIS_PERSON) && !later.includes(r));
      if (fatal) return void (await end("stopped", fatal.error.message));
      if (later.length) {
        await MessengerOffer.updateOne({ _id: offer._id }, { $pull: { tried: { $in: later.map((r) => r.t) } } });
        if (Date.now() - new Date(offer.createdAt).getTime() > GIVE_UP_MS) return void (await end("stopped", later[0].error.message));
        await sleep(pauseMs);
        return void (await again());
      }
    }
    if (left.length > part.length) await again();
    else await end("done");
  } catch (e: any) {
    console.error("[messenger offer]", e?.message || e);
    await end("stopped", e?.message || "Sending stopped.");
  }
}

// ------------------------------- One person -------------------------------

/** A Messenger chat of this account, with its Page. */
export async function messengerChat(ownerId: string, conversationId: string) {
  const conv = /^[a-f\d]{24}$/i.test(conversationId) ? await SocialConversation.findOne({ _id: conversationId, userId: ownerId, platform: "facebook" }) : null;
  if (!conv) throw new MetaError("Choose a Messenger chat.", 404);
  return { conv, page: await getAccount(ownerId, conv.accountId) };
}

type Chat = Awaited<ReturnType<typeof messengerChat>>;

/** Sends and shows it in the Social Inbox. */
async function sendTo({ conv, page }: Chat, scope: string, body: Record<string, unknown>, text: string, by: { id: string; name: string }) {
  const r = await withPermission(scope, () => graph(`/${page.accountId}/messages`, { token: accountToken(page), method: "POST", body: { recipient: { id: conv.participantId }, ...body } }));
  const now = new Date();
  await SocialMessage.create({
    userId: conv.userId, conversationId: String(conv._id), platform: "facebook", accountId: conv.accountId, participantId: conv.participantId,
    direction: "out", text, attachments: [], mid: r.message_id || null, status: "sent", sentBy: by.id, sentByName: by.name, timestamp: now,
  }).catch((e: any) => {
    if (e?.code !== 11000) throw e; // Meta's own copy was saved first
  });
  await SocialConversation.updateOne({ _id: conv._id }, { $set: { lastMessage: text.slice(0, 140), lastDirection: "out", lastMessageAt: now } });
}

/** Asks somebody who wrote in the last 24 hours if they want offers. */
export const askForOffers = (chat: Chat, title: string, by: { id: string; name: string }) =>
  sendTo(
    chat,
    OFFERS,
    { page: chat.page.accountId, message: { attachment: { type: "template", payload: { template_type: "notification_messages", title, payload: "allchat-offers" } } } },
    `${title} (asked to get offers)`,
    by,
  );

/** How many {{1}}, {{2}} … a text has. Null when they are not numbered 1, 2, 3. */
export function blanks(text: string): number | null {
  const found = [...new Set([...text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]))];
  const numbers = found.map(Number).sort((a, b) => a - b);
  return numbers.every((n, i) => n === i + 1) ? numbers.length : null;
}

export type UpdateTemplate = { id: string; name: string; language: string; text: string; status: string; blanks: number; usable: boolean };

export async function updateTemplates(pageId: string, token: string): Promise<UpdateTemplate[]> {
  const rows = await withPermission(UPDATES, () => graphAll<any>(`/${pageId}/message_templates`, { token, params: { limit: 100 } }, 300));
  return rows.map((t) => {
    const part = (type: string) => (t.components || []).find((c: any) => String(c.type).toUpperCase() === type);
    const text = String(t.body || part("BODY")?.text || "");
    const n = blanks(text);
    // Templates from elsewhere can have blanks in the title, button or with names: those can't be filled in here
    const other = JSON.stringify([t.header, part("HEADER"), part("BUTTONS"), t.buttons]).includes("{{") || part("HEADER")?.format === "IMAGE";
    return { id: String(t.id), name: t.name, language: t.language, text, status: String(t.status || "APPROVED"), blanks: n ?? 0, usable: n !== null && !!text && !other };
  });
}

export async function sendUpdate(chat: Chat, t: UpdateTemplate, values: string[], by: { id: string; name: string }) {
  const components = t.blanks ? [{ type: "body", parameters: values.slice(0, t.blanks).map((text) => ({ type: "text", text })) }] : undefined;
  const text = t.text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => values[Number(n) - 1] ?? "");
  await sendTo(chat, UPDATES, { messaging_type: "UTILITY", message: { template: { name: t.name, language: { code: t.language }, components } } }, text, by);
}
