/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import MetaConnection from "@/models/MetaConnection";
import LeadType from "@/models/LeadType";
import { metaRoute, MetaError } from "@/lib/meta-social";

export const runtime = "nodejs";

const DEFAULTS = { autoSync: true, defaultLeadTypeId: null, formStages: {}, addToContacts: true, tag: "meta-lead", autoAssign: false };

/** Lead sync settings + the Lead Pipeline stages they can point to. */
export const GET = metaRoute(async (actor) => {
  const [conn, stages] = await Promise.all([
    MetaConnection.findOne({ userId: actor.ownerId }).select("leadSync").lean(),
    LeadType.find({ userId: actor.ownerId }).select("name contacts").lean(),
  ]);
  return Response.json({
    connected: !!conn,
    settings: { ...DEFAULTS, ...((conn as any)?.leadSync || {}) },
    stages: stages.map((s: any) => ({ id: String(s._id), name: s.name, count: (s.contacts || []).length })),
  });
});

export const PUT = metaRoute(async (actor, req: Request) => {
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
  };
  conn.markModified("leadSync");
  await conn.save();
  return Response.json({ success: true, settings: conn.leadSync });
});
