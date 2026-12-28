/* eslint-disable @typescript-eslint/no-explicit-any */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { withActivity } from "@/lib/activity-route";
import { fail } from "@/lib/chat-scope";
import { graphFetch } from "@/lib/commerce";
import { consentGiven, consentMissing, consentRecord } from "@/lib/consent";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { getMetaTemplateContext, type MetaTemplateContext } from "@/lib/meta-templates";
import { rightGuard } from "@/lib/rights";
import { isTemplateLanguage } from "@/lib/template-languages";
import { libraryCard, type LibraryCard } from "@/lib/template-library-card";
import Template from "@/models/Template";

const HOUR = 3600_000;
const MOST_PAGES = 20;
/** Meta's library is the same for everybody, so one copy per language is enough */
const kept = new Map<string, { at: number; cards: LibraryCard[] }>();

async function readAll(path: string, token: string, language: string): Promise<LibraryCard[]> {
  const cards = new Map<string, LibraryCard>();
  let after = "";
  for (let page = 0; page < MOST_PAGES; page++) {
    const d: any = await graphFetch(path, token, { query: { language, limit: "100", ...(after ? { after } : {}) } });
    for (const x of Array.isArray(d) ? d : d?.data || []) {
      const card = libraryCard(x);
      if (card && (!card.language || card.language === language)) cards.set(card.name, card);
    }
    const next = d?.paging?.next ? String(d.paging?.cursors?.after || "") : "";
    if (!next || next === after) break;
    after = next;
  }
  return [...cards.values()];
}

async function library(ctx: MetaTemplateContext, language: string): Promise<LibraryCard[]> {
  const old = kept.get(language);
  if (old && Date.now() - old.at < HOUR) return old.cards;
  // Meta documents the library without an account; some tokens may only read it through theirs
  const cards = await readAll("message_template_library", ctx.token, language).catch((e) => readAll(`${ctx.wabaId}/message_template_library`, ctx.token, language).catch(() => { throw e; }));
  if (cards.length) kept.set(language, { at: Date.now(), cards });
  return cards;
}

/** Every ready-made template Meta has in ?language= */
export async function GET(req: Request) {
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const language = new URL(req.url).searchParams.get("language") || "en_US";
  if (!isTemplateLanguage(language)) return fail("WhatsApp has no templates in this language. Please choose another one.");
  try {
    return Response.json({ success: true, templates: await library(auth.ctx, language) });
  } catch (e: any) {
    console.error("[template library]", e?.meta || e);
    return fail(`Meta did not send its templates: ${e?.message || "no connection"}`, 502);
  }
}

/** Adds one to the account. Body: libraryName, name, language, buttons: [{ url } | { phone } | {}], legalConsent */
async function handlePOST(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const { userId, wabaId, token } = auth.ctx;
  const b: any = await req.json().catch(() => ({}));
  if (!consentGiven(b.legalConsent, "template")) return consentMissing("template");
  const language = String(b.language || "");
  if (!isTemplateLanguage(language)) return fail("Choose a language.");
  const name = String(b.name || "").toLowerCase().trim().replace(/[^a-z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 512);
  if (!name) return fail("Write a name for the template.");
  if (await Template.exists({ userId, name, language })) return fail(`You already have "${name}" in this language. Please choose another name.`);
  const blocked = (await limitGuard(userId, "templates")) || (await limitGuard(userId, "libraryTemplates"));
  if (blocked) return blocked;

  try {
    const card = (await library(auth.ctx, language)).find((c) => c.name === b.libraryName);
    if (!card) return fail("This template is not in Meta's library any more. Please choose another one.", 404);
    if (!card.usable) return fail("This template has a button that can only be set up in WhatsApp Manager.");

    const inputs: any[] = [];
    for (const [i, button] of card.buttons.entries()) {
      const typed = b.buttons?.[i] || {};
      if (button.type === "URL") {
        const url = String(typed.url || "").trim();
        // A fixed link: every part of AllChat can send it, a changing one needs a value for each person
        if (!/^https?:\/\/[^\s{}]+\.[^\s{}]+$/i.test(url) || url.length > 2000) return fail(`Enter the full link for the button "${button.text}", like https://example.com.`);
        inputs.push({ type: "URL", url: { base_url: url } });
      } else if (button.type === "PHONE_NUMBER") {
        const phone = `+${String(typed.phone || "").replace(/\D/g, "")}`;
        if (!/^\+\d{8,15}$/.test(phone)) return fail(`Enter the phone number for the button "${button.text}" with the country code.`);
        inputs.push({ type: "PHONE_NUMBER", phone_number: phone });
      } else if (button.type === "OTP") inputs.push({ type: "OTP", otp_type: "COPY_CODE" });
      else inputs.push({ type: button.type });
    }

    const made = await graphFetch(`${wabaId}/message_templates`, token, {
      method: "POST",
      body: { name, language, category: card.category, library_template_name: card.name, ...(inputs.length ? { library_template_button_inputs: JSON.stringify(inputs) } : {}) },
    });
    // The template as Meta made it, with its numbered boxes
    const full: any = await graphFetch(String(made.id), token, { query: { fields: "components,status,category" } }).catch((e) => { console.error("[template library] reading back:", e?.message); return {}; });
    const session: any = await getServerSession(authOptions);
    await Template.create({
      consent: consentRecord(req, "template"), userId, tenantId: session?.user?.parentTenantId || session?.user?.tenantId || null, createdBy: userId,
      name, language, category: full.category || made.category || card.category, library: card.name, metaTemplateId: made.id,
      components: full.components || [{ type: "BODY", text: card.body }], status: String(full.status || made.status || "submitted"),
    });
    await incrementUsage(userId, "templates");
    await incrementUsage(userId, "libraryTemplates");
    return Response.json({ success: true, name, status: String(full.status || made.status || "PENDING").toUpperCase() });
  } catch (e: any) {
    console.error("[template library]", e?.meta || e);
    return fail(e?.message || "Meta did not accept the template. Please try again.", 502);
  }
}

export const POST = withActivity("template_created", (ok, data) => (ok ? "" : `Template creation failed: ${data?.message || data?.error || "unknown error"}`), handlePOST);
