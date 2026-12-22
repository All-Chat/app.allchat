/* eslint-disable @typescript-eslint/no-explicit-any */
/** Lead Ads: fetch submissions from Meta, store them, and copy them into the AllChat CRM. */
import mongoose from "mongoose";
import MetaLead, { IMetaLead } from "@/models/MetaLead";
import MetaConnection from "@/models/MetaConnection";
import MetaSocialAccount from "@/models/MetaSocialAccount";
import LeadType from "@/models/LeadType";
import Contact from "@/models/Contact";
import User from "@/models/User";
import { graph, graphAll, accountToken, countUsage } from "@/lib/meta-social";
import { checkLimit } from "@/lib/limits";
import { getNextAutoAssignedUser } from "@/lib/autoAssignment";
import { notifyCustomer, templateCost, TemplateRef } from "@/lib/appointment-reminders";

export const LEAD_FIELDS = "id,created_time,field_data,ad_id,ad_name,adset_name,campaign_id,campaign_name,form_id,platform,is_organic";

const formNameCache = new Map<string, string>();

async function formName(formId: string, token: string) {
  if (!formId) return "";
  if (formNameCache.has(formId)) return formNameCache.get(formId)!;
  try {
    const r = await graph(`/${formId}`, { token, params: { fields: "name" } });
    formNameCache.set(formId, r.name || "");
    return r.name || "";
  } catch {
    return "";
  }
}

export function parseFields(fieldData: any[] = []) {
  const fields: Record<string, string> = {};
  for (const f of fieldData) fields[f.name] = (f.values || []).join(", ");
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const hit = Object.keys(fields).find((x) => x.toLowerCase() === k);
      if (hit && fields[hit]) return fields[hit];
    }
    return "";
  };
  const name = pick("full_name", "name") || [pick("first_name"), pick("last_name")].filter(Boolean).join(" ");
  return { fields, name, email: pick("email", "work_email"), phone: pick("phone_number", "phone", "mobile_number", "whatsapp_number") };
}

export const cleanPhone = (p: string) => String(p || "").replace(/[^\d]/g, "");

/** Save one raw lead from the Graph API. Returns the stored lead and whether it is new. */
export async function storeLead(ownerId: string, pageId: string, pageName: string, raw: any, token: string) {
  const { fields, name, email, phone } = parseFields(raw.field_data);
  const doc: Partial<IMetaLead> = {
    userId: ownerId,
    leadgenId: raw.id,
    platform: raw.platform === "ig" ? "instagram" : "facebook",
    isOrganic: !!raw.is_organic,
    pageId,
    pageName,
    formId: raw.form_id || "",
    formName: await formName(raw.form_id, token),
    adId: raw.ad_id || "",
    adName: raw.ad_name || "",
    adsetName: raw.adset_name || "",
    campaignId: raw.campaign_id || "",
    campaignName: raw.campaign_name || "",
    fields,
    name: name || "Facebook lead",
    email,
    phone: cleanPhone(phone),
    createdTime: raw.created_time ? new Date(raw.created_time) : new Date(),
  };
  const before = await MetaLead.findOne({ userId: ownerId, leadgenId: raw.id }).select("_id").lean();
  const lead = await MetaLead.findOneAndUpdate({ userId: ownerId, leadgenId: raw.id }, { $set: doc }, { upsert: true, new: true });
  return { lead: lead!, isNew: !before };
}

/** Webhook entry point: a new lead id arrived for a Page. */
export async function handleLeadgen(pageId: string, leadgenId: string) {
  const accounts = await MetaSocialAccount.find({ platform: "facebook", accountId: pageId, enabled: true });
  for (const acc of accounts) {
    try {
      const token = accountToken(acc);
      const raw = await graph(`/${leadgenId}`, { token, params: { fields: LEAD_FIELDS } });
      const { lead, isNew } = await storeLead(acc.userId, pageId, acc.name, raw, token);
      const conn = await MetaConnection.findOne({ userId: acc.userId }).select("leadSync").lean();
      if (isNew && conn?.leadSync?.autoSync !== false) await pushLeadToCrm(String(lead._id)).catch((e) => console.error("[Meta Leads] CRM:", e?.message));
      if (isNew && conn?.leadSync?.whatsapp?.enabled) await sendLeadWhatsApp(String(lead._id)).catch((e) => console.error("[Meta Leads] WhatsApp:", e?.message));
    } catch (e: any) {
      console.error(`[Meta Leads] ${leadgenId} for page ${pageId}:`, e?.message);
    }
  }
}

/** Download a form's leads (up to 500 most recent) and store them. */
export async function pullFormLeads(ownerId: string, pageId: string, formId: string) {
  const acc = await MetaSocialAccount.findOne({ userId: ownerId, platform: "facebook", accountId: pageId });
  if (!acc) throw new Error("Page not connected");
  const token = accountToken(acc);
  const rows = await graphAll(`/${formId}/leads`, { token, params: { fields: LEAD_FIELDS, limit: 100 } }, 500);
  const conn = await MetaConnection.findOne({ userId: ownerId }).select("leadSync").lean();
  let added = 0;
  for (const raw of rows) {
    const { lead, isNew } = await storeLead(ownerId, pageId, acc.name, { ...raw, form_id: raw.form_id || formId }, token);
    if (isNew) {
      added++;
      if (conn?.leadSync?.autoSync !== false) await pushLeadToCrm(String(lead._id));
    }
  }
  return { total: rows.length, added };
}

/** Copy a lead into a Lead Pipeline stage (and All Contacts). */
export async function pushLeadToCrm(leadId: string, forceLeadTypeId?: string) {
  const lead = await MetaLead.findById(leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  const conn: any = await MetaConnection.findOne({ userId: lead.userId }).lean();
  const settings = conn?.leadSync || {};
  const stageId = forceLeadTypeId || settings.formStages?.[lead.formId] || settings.defaultLeadTypeId;

  const fail = async (error: string) => {
    lead.crm = { ...(lead.crm as any), synced: false, error };
    await lead.save();
    return { ok: false, error };
  };

  if (!stageId || !mongoose.isValidObjectId(stageId)) return fail("Choose a pipeline stage in Lead Ads → Sync Settings.");
  const stage: any = await LeadType.findOne({ _id: stageId, userId: lead.userId });
  if (!stage) return fail("The chosen pipeline stage no longer exists.");
  if (!lead.phone) return fail("This lead has no phone number, so it can't be added to the pipeline.");

  const extra = Object.entries(lead.fields || {})
    .filter(([k]) => !/^(full_name|first_name|last_name|phone_number|email)$/i.test(k))
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`);
  const notes = [
    `${lead.platform === "instagram" ? "Instagram" : "Facebook"} Lead Ad${lead.formName ? ` · form "${lead.formName}"` : ""}`,
    lead.campaignName ? `Campaign: ${lead.campaignName}${lead.adName ? ` / ${lead.adName}` : ""}` : "",
    lead.email ? `Email: ${lead.email}` : "",
    ...extra,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2000);

  const already = (stage.contacts || []).some((c: any) => cleanPhone(c.phone) === lead.phone);
  if (!already) {
    let assignedTo: any = null;
    if (settings.autoAssign) {
      const owner: any = await User.findById(lead.userId).select("tenantId").lean();
      if (owner?.tenantId) assignedTo = await getNextAutoAssignedUser(owner.tenantId).catch(() => null);
    }
    stage.contacts.push({
      name: lead.name || "Facebook lead",
      phone: lead.phone,
      notes,
      source: lead.platform === "instagram" ? "Instagram" : "Facebook",
      assignedTo,
    });
    await stage.save();
  }

  if (settings.addToContacts !== false) {
    const tag = (settings.tag || "").trim();
    await Contact.updateOne(
      { userId: lead.userId, phone: lead.phone },
      {
        $setOnInsert: { createdAt: new Date() },
        $set: { name: lead.name || "Facebook lead", email: lead.email || "", source: lead.platform === "instagram" ? "Instagram Lead Ads" : "Facebook Lead Ads", updatedAt: new Date() },
        ...(tag ? { $addToSet: { tags: tag } } : {}),
      },
      { upsert: true }
    ).catch((e: any) => console.warn("[Meta Leads] contact upsert:", e?.message));
  }

  lead.crm = { synced: true, leadTypeId: String(stage._id), leadTypeName: stage.name, syncedAt: new Date(), error: null };
  await lead.save();
  return { ok: true, stage: stage.name, duplicate: already };
}


// ---------------------------------------------------------------------------
// WhatsApp welcome message to new leads
// ---------------------------------------------------------------------------

/** Values for {placeholders} in the template: name, first_name, phone, email, form, campaign, ad, page + every form field. */
export function leadVars(lead: Pick<IMetaLead, "name" | "phone" | "email" | "formName" | "campaignName" | "adName" | "pageName" | "fields">) {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(lead.fields || {})) vars[k.toLowerCase().replace(/[^a-z0-9_]/g, "_")] = String(v || "");
  return {
    ...vars,
    name: lead.name || "there",
    first_name: (lead.name || "there").split(/\s+/)[0],
    phone: lead.phone || "",
    email: lead.email || "",
    form: lead.formName || "",
    campaign: lead.campaignName || "",
    ad: lead.adName || "",
    page: lead.pageName || "",
  };
}

/** Digits only; a 10-digit number gets the default country code. */
export function waPhone(phone: string, defaultCc = "91") {
  const d = cleanPhone(phone);
  if (d.length === 10 && /^\d{1,4}$/.test(defaultCc)) return defaultCc + d;
  return d;
}

/**
 * Send the Lead Sync WhatsApp template to one lead.
 * Automatic sends only happen once per lead; `manual` lets someone resend on purpose.
 */
export async function sendLeadWhatsApp(leadId: string, opts: { manual?: boolean } = {}) {
  const lead = await MetaLead.findOneAndUpdate(
    opts.manual ? { _id: leadId, "whatsapp.status": { $ne: "sending" } } : { _id: leadId, "whatsapp.status": null },
    { $set: { "whatsapp.status": "sending", "whatsapp.at": new Date(), "whatsapp.error": null } },
    { new: true }
  );
  if (!lead) return { ok: false, error: opts.manual ? "A message to this lead is already being sent." : "Already handled" };

  const done = async (r: { ok: boolean; error?: string; charged?: number }, template = "") => {
    await MetaLead.updateOne(
      { _id: lead._id },
      { $set: { "whatsapp.status": r.ok ? "sent" : "failed", "whatsapp.at": new Date(), "whatsapp.error": r.ok ? null : r.error || "Failed", "whatsapp.charged": r.charged || 0, "whatsapp.template": template } }
    );
    return r;
  };

  const conn: any = await MetaConnection.findOne({ userId: lead.userId }).select("leadSync").lean();
  const wa = conn?.leadSync?.whatsapp || {};
  const tpl: TemplateRef | null = wa.template?.name ? wa.template : null;
  if (!tpl) return done({ ok: false, error: "Choose a WhatsApp template in Lead Ads → Lead Sync Settings." });
  const phone = waPhone(lead.phone, wa.defaultCountryCode || "91");
  if (phone.length < 11) return done({ ok: false, error: lead.phone ? "The phone number looks incomplete (no country code)." : "This lead has no phone number." }, tpl.name);

  const lim = await checkLimit(lead.userId, "leadWhatsApp");
  if (!lim.allowed) return done({ ok: false, error: lim.message || "Plan limit for Lead Ads WhatsApp messages reached." }, tpl.name);
  const cost = await templateCost(lead.userId, tpl, phone);
  if (!cost.affordable) return done({ ok: false, error: "Not enough wallet balance to send the WhatsApp message." }, tpl.name);

  const r = await notifyCustomer({
    userId: lead.userId,
    phone,
    template: tpl,
    text: "",
    vars: leadVars(lead),
    preferredNumberId: wa.numberId || null,
    purpose: `Lead Ads WhatsApp${lead.formName ? ` · ${lead.formName}` : ""}`,
    meta: { source: "meta-leads", leadgenId: lead.leadgenId, formId: lead.formId },
  });
  if (r.ok) countUsage(lead.userId, "leadWhatsApp");
  return done(r, tpl.name);
}

/** Send a test of the configured template to any number, with example lead values. */
export async function sendLeadWhatsAppTest(ownerId: string, phoneRaw: string) {
  const conn: any = await MetaConnection.findOne({ userId: ownerId }).select("leadSync").lean();
  const wa = conn?.leadSync?.whatsapp || {};
  if (!wa.template?.name) return { ok: false, error: "Choose and save a template first." };
  const phone = waPhone(phoneRaw, wa.defaultCountryCode || "91");
  if (phone.length < 11) return { ok: false, error: "Enter the number with country code." };
  const cost = await templateCost(ownerId, wa.template, phone);
  if (!cost.affordable) return { ok: false, error: "Not enough wallet balance." };
  return notifyCustomer({
    userId: ownerId,
    phone,
    template: wa.template,
    text: "",
    vars: leadVars({ name: "Test Lead", phone, email: "test@example.com", formName: "Test form", campaignName: "Test campaign", adName: "Test ad", pageName: "Your Page", fields: {} }),
    preferredNumberId: wa.numberId || null,
    purpose: "Lead Ads WhatsApp · test message",
    meta: { source: "meta-leads", test: true },
  });
}
