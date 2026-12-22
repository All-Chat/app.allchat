/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import MetaConnection from "@/models/MetaConnection";
import LeadType from "@/models/LeadType";
import { metaRoute, MetaError, requirePage, requireCan } from "@/lib/meta-social";

export const runtime = "nodejs";

const WA_DEFAULTS = { enabled: false, template: null, numberId: null, defaultCountryCode: "91" };
const DEFAULTS = { autoSync: true, defaultLeadTypeId: null, formStages: {}, addToContacts: true, tag: "meta-lead", autoAssign: false, whatsapp: WA_DEFAULTS };

const str = (v: any, max = 200) => String(v ?? "").slice(0, max);
/** Keep only the template fields the sender understands. */
function cleanTemplate(t: any) {
  if (!t?.name || typeof t.name !== "string") return null;
  return {
    name: str(t.name, 512),
    language: str(t.language || "en", 20),
    category: str(t.category, 20).toUpperCase(),
    headerType: str(t.headerType, 20).toUpperCase(),
    params: (Array.isArray(t.params) ? t.params : []).slice(0, 20).map((p: any) => str(p, 500)),
    headerParams: (Array.isArray(t.headerParams) ? t.headerParams : []).slice(0, 1).map((p: any) => str(p, 200)),
    buttonParams: (Array.isArray(t.buttonParams) ? t.buttonParams : [])
      .slice(0, 3)
      .map((b: any) => ({ index: Math.max(0, Math.min(9, Number(b?.index) || 0)), value: str(b?.value, 500) })),
    media: t.media?.url && /^https:\/\//.test(t.media.url) ? { url: str(t.media.url, 1000), filename: str(t.media.filename, 120) } : null,
  };
}

/** Lead sync settings + the Lead Pipeline stages they can point to. */
export const GET = metaRoute(async (actor) => {
  requirePage(actor, "/lead-ads", "/lead-ads/forms", "/lead-ads/settings");
  const [conn, stages] = await Promise.all([
    MetaConnection.findOne({ userId: actor.ownerId }).select("leadSync").lean(),
    LeadType.find({ userId: actor.ownerId }).select("name contacts").lean(),
  ]);
  return Response.json({
    connected: !!conn,
    settings: { ...DEFAULTS, ...((conn as any)?.leadSync || {}), whatsapp: { ...WA_DEFAULTS, ...((conn as any)?.leadSync?.whatsapp || {}) } },
    canEditWhatsApp: actor.isOwner,
    stages: stages.map((s: any) => ({ id: String(s._id), name: s.name, count: (s.contacts || []).length })),
  });
});

export const PUT = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/lead-ads/settings", "/lead-ads/forms");
  await requireCan(actor, "manageLeads");
  const b = await req.json().catch(() => ({}));
  const conn = await MetaConnection.findOne({ userId: actor.ownerId });
  if (!conn) throw new MetaError("Connect Facebook first.", 412);

  const stageIds = new Set((await LeadType.find({ userId: actor.ownerId }).select("_id").lean()).map((s: any) => String(s._id)));
  const okStage = (id: any) => (id && mongoose.isValidObjectId(id) && stageIds.has(String(id)) ? String(id) : null);

  const formStages: Record<string, string> = {};
  for (const [formId, stage] of Object.entries(b.formStages || {})) {
    const s = okStage(stage);
    if (/^\d+$/.test(formId) && s) formStages[formId] = s;
  }
  conn.leadSync = {
    autoSync: b.autoSync !== false,
    defaultLeadTypeId: okStage(b.defaultLeadTypeId),
    formStages,
    addToContacts: b.addToContacts !== false,
    tag: String(b.tag ?? "meta-lead").trim().slice(0, 40),
    autoAssign: !!b.autoAssign,
    // WhatsApp messages cost money: only the owner can change them; team members keep what's saved
    whatsapp: actor.isOwner
      ? {
          enabled: !!b.whatsapp?.enabled && !!cleanTemplate(b.whatsapp?.template),
          template: cleanTemplate(b.whatsapp?.template),
          numberId: b.whatsapp?.numberId ? str(b.whatsapp.numberId, 40) : null,
          defaultCountryCode: /^\d{1,4}$/.test(String(b.whatsapp?.defaultCountryCode || "")) ? String(b.whatsapp.defaultCountryCode) : "91",
        }
      : (conn.leadSync as any)?.whatsapp || WA_DEFAULTS,
  };
  if (actor.isOwner && b.whatsapp?.enabled && !conn.leadSync.whatsapp?.enabled) throw new MetaError("Choose an approved WhatsApp template before turning this on.");
  conn.markModified("leadSync");
  await conn.save();
  return Response.json({ success: true, settings: conn.leadSync });
});
