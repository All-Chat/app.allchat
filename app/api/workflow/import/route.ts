/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import Workflow from "@/models/Workflow";
import Tag from "@/models/Tag";
import Form from "@/models/Form";
import User from "@/models/User";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkLimit, incrementUsage } from "@/lib/limits";
import { isSocialChannel } from "@/lib/social-channel";
import { commentSettings, NO_SOCIAL, socialLabel } from "@/lib/social-workflow-input";

// ==========================================
// IMPORT WORKFLOW FROM AN EXPORTED .json FILE
// Makes the imported workflow work in THIS account, wherever it came from:
//   1. Every step ID and button ID is regenerated, so button clicks never
//      collide with the workflow it was exported from (the webhook matches
//      button IDs across all of a number's workflows).
//   2. Tag and form references are remapped: kept if they belong to this
//      user, otherwise matched by name, otherwise created from the definition
//      embedded in the file. References that can't be resolved are cleared
//      so they don't point at another account's data.
// ==========================================

const newId = () => new mongoose.Types.ObjectId().toString().slice(-12) + Math.random().toString(36).slice(2, 6);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const limitResponse = (resource: string, limitCheck: any) =>
  NextResponse.json(
    {
      success: false,
      message: `${resource[0].toUpperCase()}${resource.slice(1, -1)} limit reached (${limitCheck.currentUsage}/${limitCheck.limit} ${resource} per ${limitCheck.period}). The imported workflow needs to create ${resource} it uses. Contact admin to increase your limit.`,
      limitExceeded: true,
    },
    { status: 429 }
  );

export async function POST(req: Request) {
  const forbidden = await rightGuard("automation");
  if (forbidden) return forbidden;
  await connectDB();

  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    let body = await req.json();
    // { copyOf: id } copies one of the user's own workflows. The copy starts switched off, so two don't answer at once.
    if (body?.copyOf) {
      const from: any = mongoose.isValidObjectId(body.copyOf) ? await Workflow.findOne({ _id: body.copyOf, userId }).lean() : null;
      if (!from) return NextResponse.json({ success: false, message: "Workflow not found" }, { status: 404 });
      body = { ...from, name: `${String(from.name || "Workflow").slice(0, 73)} (copy)`, active: false, resources: {}, copied: { number: from.wabaPhoneNumberId || null, label: from.wabaPhoneNumber || null, posts: from.comment?.posts || [] } };
    }
    const { steps: rawSteps, rootStepId: rawRootId, resources = {}, wabaPhoneNumberId: bodyWabaPhoneNumberId } = body || {};
    const active = body?.active !== false;

    // ---------- Validate ----------
    const triggers = (Array.isArray(body?.triggers) ? body.triggers : [])
      .map((t: any) => (typeof t === "string" ? { keyword: t, matchMode: "contains" } : t))
      .filter((t: any) => t && typeof t.keyword === "string" && t.keyword.trim() !== "")
      .map((t: any) => ({ keyword: t.keyword, matchMode: t.matchMode === "exact" ? "exact" : "contains" }));

    if (triggers.length === 0) {
      return NextResponse.json({ success: false, message: "File has no valid triggers" }, { status: 400 });
    }
    if (!rawSteps || typeof rawSteps !== "object" || Array.isArray(rawSteps) || !rawRootId || !rawSteps[rawRootId]) {
      return NextResponse.json({ success: false, message: "File has no valid root step" }, { status: 400 });
    }

    const wfLimit = await checkLimit(userId, "workflows");
    if (!wfLimit.allowed) return limitResponse("workflows", wfLimit);

    const tenantId = (session?.user as any)?.parentTenantId || (session?.user as any)?.tenantId || null;

    // ---------- Collect tag/form references ----------
    const stepList: any[] = Object.values(rawSteps).filter((s: any) => s && typeof s === "object");
    const tagIds = new Set<string>();
    const formIds = new Set<string>();
    for (const s of stepList) {
      if (s.selectedTag) tagIds.add(String(s.selectedTag));
      if (s.selectedForm) formIds.add(String(s.selectedForm));
      for (const b of Array.isArray(s.buttons) ? s.buttons : []) {
        if (b?.applyTagId) tagIds.add(String(b.applyTagId));
      }
    }

    const tagDefs = new Map<string, any>((Array.isArray(resources.tags) ? resources.tags : []).map((t: any) => [String(t._id), t]));
    const formDefs = new Map<string, any>((Array.isArray(resources.forms) ? resources.forms : []).map((f: any) => [String(f._id), f]));

    // ---------- Resolve tags ----------
    const tagMap = new Map<string, string | null>();
    for (const oldId of tagIds) {
      if (mongoose.isValidObjectId(oldId)) {
        const own = await Tag.findOne({ _id: oldId, userId }).select("_id").lean<any>();
        if (own) { tagMap.set(oldId, String(own._id)); continue; }
      }
      const def = tagDefs.get(oldId);
      const name = typeof def?.name === "string" ? def.name.trim() : "";
      if (!name) { tagMap.set(oldId, null); continue; }

      const byName = await Tag.findOne({ userId, name: new RegExp(`^${escapeRegex(name)}$`, "i"), isCampaignSpecific: { $ne: true } })
        .select("_id")
        .lean<any>();
      if (byName) { tagMap.set(oldId, String(byName._id)); continue; }

      const tagLimit = await checkLimit(userId, "tags");
      if (!tagLimit.allowed) return limitResponse("tags", tagLimit);
      const created = await Tag.create({ userId, tenantId, createdBy: userId, name });
      await incrementUsage(userId, "tags");
      tagMap.set(oldId, String(created._id));
    }

    // ---------- Resolve forms ----------
    const formMap = new Map<string, string | null>();
    for (const oldId of formIds) {
      if (mongoose.isValidObjectId(oldId)) {
        const own = await Form.findOne({ _id: oldId, userId }).select("_id").lean<any>();
        if (own) { formMap.set(oldId, String(own._id)); continue; }
      }
      const def = formDefs.get(oldId);
      const name = typeof def?.name === "string" ? def.name.trim() : "";
      if (!name || !Array.isArray(def.fields)) { formMap.set(oldId, null); continue; }

      const byName = await Form.findOne({ userId, name: new RegExp(`^${escapeRegex(name)}$`, "i") }).select("_id").lean<any>();
      if (byName) { formMap.set(oldId, String(byName._id)); continue; }

      const formLimit = await checkLimit(userId, "forms");
      if (!formLimit.allowed) return limitResponse("forms", formLimit);
      const created = await Form.create({
        userId,
        tenantId,
        createdBy: userId,
        name,
        fields: def.fields.map((f: any) => {
          const rest = { ...(f || {}) };
          delete rest._id;
          return rest;
        }),
        ...(def.completionMessage ? { completionMessage: def.completionMessage } : {}),
        ...(def.abandonmentMessage ? { abandonmentMessage: def.abandonmentMessage } : {}),
      });
      await incrementUsage(userId, "forms");
      formMap.set(oldId, String(created._id));
    }

    // ---------- Regenerate step & button IDs ----------
    const stepIdMap = new Map<string, string>();
    for (const key of Object.keys(rawSteps)) stepIdMap.set(key, newId());
    const mapStep = (id: any) => (id && stepIdMap.has(String(id)) ? stepIdMap.get(String(id))! : null);

    const steps: Record<string, any> = {};
    for (const [oldKey, s] of Object.entries<any>(rawSteps)) {
      if (!s || typeof s !== "object") continue;
      const id = stepIdMap.get(oldKey)!;
      const step: any = { ...s, id };

      if ("nextStepId" in step) step.nextStepId = mapStep(step.nextStepId);
      for (const k of ["bookedTagStepId", "rescheduledStepId", "rescheduledTagStepId", "cancelledStepId", "cancelledTagStepId"]) {
        if (k in step) step[k] = mapStep(step[k]);
      }
      // Logic & action steps: exits and Go To targets
      if (step.outputs && typeof step.outputs === "object") {
        step.outputs = Object.fromEntries(
          Object.entries<any>(step.outputs).map(([h, t]) => [h, (Array.isArray(t) ? t : [t]).map(mapStep).filter(Boolean)])
        );
      }
      if (step.config?.stepId) step.config = { ...step.config, stepId: mapStep(step.config.stepId) || "" };
      if (step.selectedTag) step.selectedTag = tagMap.get(String(step.selectedTag)) ?? null;
      if (step.selectedForm) step.selectedForm = formMap.get(String(step.selectedForm)) ?? null;

      step.buttons = (Array.isArray(s.buttons) ? s.buttons : []).map((b: any) => ({
        ...b,
        id: newId(),
        nextStepId: mapStep(b?.nextStepId),
        tagNodeId: mapStep(b?.tagNodeId),
        optInNodeId: mapStep(b?.optInNodeId),
        applyTagId: b?.applyTagId ? tagMap.get(String(b.applyTagId)) ?? null : null,
      }));

      if (Array.isArray(s.triggerActions)) {
        step.triggerActions = s.triggerActions
          .map((a: any) => ({ ...a, stepId: mapStep(a?.stepId) }))
          .filter((a: any) => a.stepId);
      }

      steps[id] = step;
    }

    // Buttons that apply a tag take it from their linked tag node; keep that in sync.
    for (const step of Object.values<any>(steps)) {
      for (const b of step.buttons) {
        if (b.tagNodeId && steps[b.tagNodeId]) b.applyTagId = steps[b.tagNodeId].selectedTag || null;
      }
    }

    const rootStepId = stepIdMap.get(String(rawRootId))!;

    // ---------- WABA number (same priority as normal create) ----------
    let wabaPhoneNumberId: string | null = null;
    let wabaPhoneNumber: string | null = null;
    const userDoc = await User.findById(userId).select("whatsappPhoneNumberId whatsappNumbers");
    if (userDoc) {
      const nums: any[] = userDoc.whatsappNumbers || [];
      if (bodyWabaPhoneNumberId) {
        wabaPhoneNumberId = bodyWabaPhoneNumberId;
        wabaPhoneNumber = nums.find((n) => n.whatsappPhoneNumberId === bodyWabaPhoneNumberId)?.name || null;
        if (isSocialChannel(bodyWabaPhoneNumberId)) {
          wabaPhoneNumber = await socialLabel(bodyWabaPhoneNumberId);
          if (!wabaPhoneNumber) return NextResponse.json({ success: false, message: NO_SOCIAL }, { status: 400 });
        }
      } else {
        const pick = nums.find((n) => n.isActive && n.whatsappPhoneNumberId) || nums.find((n) => n.whatsappPhoneNumberId);
        if (pick) {
          wabaPhoneNumberId = pick.whatsappPhoneNumberId;
          wabaPhoneNumber = pick.name || null;
        }
      }
      if (!wabaPhoneNumberId && userDoc.whatsappPhoneNumberId) wabaPhoneNumberId = userDoc.whatsappPhoneNumberId;
    }

    if (body.copied) {
      wabaPhoneNumberId = body.copied.number || wabaPhoneNumberId;
      wabaPhoneNumber = body.copied.label || wabaPhoneNumber;
    }

    const wf = await Workflow.create({
      userId,
      tenantId,
      createdBy: userId,
      wabaPhoneNumberId,
      wabaPhoneNumber,
      name: typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : "Imported workflow",
      triggers,
      ...(isSocialChannel(wabaPhoneNumberId) && body?.triggerType === "comment" ? { triggerType: "comment", comment: { ...commentSettings(body.comment), posts: body.copied?.posts || [] } } : {}),
      steps,
      rootStepId,
      active,
    });
    await incrementUsage(userId, "workflows");

    const unresolved = [...tagMap.values(), ...formMap.values()].filter((v) => v === null).length;

    return NextResponse.json({ success: true, wf, unresolved });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
