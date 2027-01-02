import { accountToken, countUsage, getAccount, graph, metaRoute, MetaError, requireCan, requireLimit, requirePage, withPermission } from "@/lib/meta-social";
import { blanks, messengerChat, sendUpdate, UPDATES, updateTemplates } from "@/lib/messenger-messages";

export const runtime = "nodejs";

const PAGE = "/social/messenger";
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim().slice(0, 500)) : []);

async function pageOf(ownerId: string, id: unknown) {
  const acc = await getAccount(ownerId, String(id));
  if (acc.platform !== "facebook") throw new MetaError("Choose a Facebook Page.");
  return acc;
}

/** The update templates of a Page. ?accountId= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE);
  const page = await pageOf(actor.ownerId, new URL(req.url).searchParams.get("accountId"));
  return Response.json({ templates: await updateTemplates(page.accountId, accountToken(page)) });
});

/** Makes a template; Meta checks it. { accountId, name, language, text, examples: ["…"] } with {{1}}, {{2}} in the text */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE);
  await requireCan(actor, "engage");
  const b = await req.json().catch(() => ({}));
  const page = await pageOf(actor.ownerId, b.accountId);
  const name = String(b.name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 100);
  const text = String(b.text || "").trim();
  const language = String(b.language || "en");
  const examples = list(b.examples);
  if (!name) throw new MetaError("Give the template a name in English letters or numbers.");
  if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) throw new MetaError("Choose a language.");
  if (!text || text.length > 1000) throw new MetaError("Write the message, with at most 1,000 letters.");
  const n = blanks(text);
  if (n === null) throw new MetaError("Number the blanks in order: {{1}}, {{2}}, {{3}}.");
  if (examples.length < n || examples.slice(0, n).some((e) => !e)) throw new MetaError("Give an example for every blank.");
  const component = { type: "BODY", text, ...(n ? { example: { body_text: [examples.slice(0, n)] } } : {}) };
  const r = await withPermission(UPDATES, () =>
    graph(`/${page.accountId}/message_templates`, { token: accountToken(page), method: "POST", body: { name, language, category: "UTILITY", components: [component] } }),
  );
  return Response.json({ success: true, status: r.status || "PENDING" });
});

/** Sends an update to one customer. { conversationId, template: name, language, values: ["…"] } */
export const PUT = metaRoute(async (actor, req: Request) => {
  requirePage(actor, PAGE);
  await requireCan(actor, "engage");
  const b = await req.json().catch(() => ({}));
  const chat = await messengerChat(actor.ownerId, String(b.conversationId || ""));
  const t = (await updateTemplates(chat.page.accountId, accountToken(chat.page))).find((x) => x.name === b.template && x.language === b.language);
  if (!t) throw new MetaError("That template was not found.", 404);
  if (t.status !== "APPROVED") throw new MetaError("Meta has not approved this template yet.");
  if (!t.usable) throw new MetaError("This template can't be sent from AllChat. Make a new one here.");
  const values = list(b.values);
  if (values.length < t.blanks || values.slice(0, t.blanks).some((v) => !v)) throw new MetaError("Fill in every blank.");
  await requireLimit(actor.ownerId, "messengerUpdates");
  await sendUpdate(chat, t, values, { id: actor.actorId, name: actor.actorName });
  countUsage(actor.ownerId, "messengerUpdates");
  return Response.json({ success: true });
});
