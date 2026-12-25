/* eslint-disable @typescript-eslint/no-explicit-any */
import { numberOk } from "@/lib/phone";
import MetaLead from "@/models/MetaLead";
import { metaRoute, MetaError, requirePage, requireCan } from "@/lib/meta-social";
import { pullFormLeads, pushLeadToCrm, sendLeadWhatsApp, sendLeadWhatsAppTest, waPhone } from "@/lib/meta-leads";
import MetaConnection from "@/models/MetaConnection";
import { templateCost } from "@/lib/appointment-reminders";

export const runtime = "nodejs";
export const maxDuration = 300;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lead submissions. ?q= &formId= &platform= &crm=synced|pending &from= &to= &page= */
export const GET = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/lead-ads");
  const u = new URL(req.url);
  const q: any = { userId: actor.ownerId };
  const s = (u.searchParams.get("q") || "").trim().slice(0, 60);
  if (s) q.$or = ["name", "email", "phone", "formName", "campaignName"].map((k) => ({ [k]: new RegExp(esc(s), "i") }));
  const formId = u.searchParams.get("formId");
  if (formId) q.formId = formId;
  const platform = u.searchParams.get("platform");
  if (platform === "facebook" || platform === "instagram") q.platform = platform;
  const crm = u.searchParams.get("crm");
  if (crm === "synced") q["crm.synced"] = true;
  if (crm === "pending") q["crm.synced"] = { $ne: true };
  const from = u.searchParams.get("from");
  const to = u.searchParams.get("to");
  if (from || to) {
    q.createdTime = {};
    if (from) q.createdTime.$gte = new Date(from);
    if (to) q.createdTime.$lte = new Date(`${to}T23:59:59`);
  }
  const all = u.searchParams.get("all") === "1"; // export
  const page = Math.max(1, Number(u.searchParams.get("page")) || 1);
  const size = all ? 5000 : 25;

  const since7 = new Date(Date.now() - 7 * 86400000);
  const [leads, total, stats] = await Promise.all([
    MetaLead.find(q).sort({ createdTime: -1 }).skip((page - 1) * size).limit(size).lean(),
    MetaLead.countDocuments(q),
    MetaLead.aggregate([
      { $match: { userId: actor.ownerId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          last7: { $sum: { $cond: [{ $gte: ["$createdTime", since7] }, 1, 0] } },
          synced: { $sum: { $cond: ["$crm.synced", 1, 0] } },
          instagram: { $sum: { $cond: [{ $eq: ["$platform", "instagram"] }, 1, 0] } },
        },
      },
    ]),
  ]);
  const forms = await MetaLead.aggregate([
    { $match: { userId: actor.ownerId } },
    { $group: { _id: "$formId", name: { $first: "$formName" }, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  return Response.json({
    leads,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / size)),
    stats: stats[0] || { total: 0, last7: 0, synced: 0, instagram: 0 },
    forms: forms.map((f) => ({ id: f._id, name: f.name || f._id, count: f.count })),
  });
});

/**
 *  { action: "pull", pageId, formId }          download a form's leads from Meta
 *  { action: "push", ids: [...], leadTypeId? }  copy leads into the Lead Pipeline
 *  { action: "delete", ids: [...] }             remove from AllChat (not from Meta)
 *  { action: "whatsapp-quote", ids }            how many WhatsApp messages and the estimated cost
 *  { action: "whatsapp", ids }                  send the Lead Sync WhatsApp template now
 *  { action: "whatsapp-test", phone }           send a test of the template (owner only)
 */
export const POST = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/lead-ads", "/lead-ads/forms");
  await requireCan(actor, "manageLeads");
  const b = await req.json().catch(() => ({}));
  if (b.action === "pull") {
    if (!b.pageId || !b.formId) throw new MetaError("pageId and formId are required");
    return Response.json({ success: true, ...(await pullFormLeads(actor.ownerId, String(b.pageId), String(b.formId))) });
  }
  if (b.action === "whatsapp-test") {
    if (!actor.isOwner) throw new MetaError("Only the account owner can send test messages.", 403);
    const r = await sendLeadWhatsAppTest(actor.ownerId, String(b.phone || ""));
    if (!r.ok) throw new MetaError(r.error || "Could not send");
    return Response.json({ success: true, charged: r.charged || 0 });
  }
  const ids: string[] = (Array.isArray(b.ids) ? b.ids : []).slice(0, 500).map(String);
  if (b.action === "whatsapp-quote" || b.action === "whatsapp") {
    const conn: any = await MetaConnection.findOne({ userId: actor.ownerId }).select("leadSync.whatsapp").lean();
    const wa = conn?.leadSync?.whatsapp || {};
    if (!wa.template?.name) throw new MetaError("Choose a WhatsApp template in Lead Ads → Lead Sync Settings first.");
    const leads = await MetaLead.find({ _id: { $in: ids.slice(0, 200) }, userId: actor.ownerId }).select("phone").lean();
    const withPhone = leads.filter((l) => numberOk(waPhone(l.phone, wa.defaultCountryCode || "91")));
    if (b.action === "whatsapp-quote") {
      const c = withPhone.length ? await templateCost(actor.ownerId, wa.template, waPhone(withPhone[0].phone, wa.defaultCountryCode || "91")) : { price: 0, affordable: true };
      return Response.json({ count: withPhone.length, skipped: leads.length - withPhone.length, price: c.price, total: c.price * withPhone.length, template: wa.template.name });
    }
    let sent = 0;
    const errors: string[] = [];
    for (const l of withPhone) {
      const r = await sendLeadWhatsApp(String(l._id), { manual: true });
      if (r.ok) sent++;
      else if (r.error && !errors.includes(r.error)) errors.push(r.error);
      if (r.error?.includes("wallet")) break; // stop when money runs out
    }
    return Response.json({ success: true, sent, failed: withPhone.length - sent, skipped: leads.length - withPhone.length, errors });
  }
  const owned = await MetaLead.find({ _id: { $in: ids }, userId: actor.ownerId }).select("_id").lean();
  if (b.action === "push") {
    let ok = 0;
    const errors: string[] = [];
    for (const l of owned) {
      const r = await pushLeadToCrm(String(l._id), b.leadTypeId || undefined);
      if (r.ok) ok++;
      else if (r.error && !errors.includes(r.error)) errors.push(r.error);
    }
    return Response.json({ success: true, synced: ok, failed: owned.length - ok, errors });
  }
  if (b.action === "delete") {
    const r = await MetaLead.deleteMany({ _id: { $in: owned.map((l) => l._id) } });
    return Response.json({ success: true, deleted: r.deletedCount });
  }
  throw new MetaError("Unknown action");
});
