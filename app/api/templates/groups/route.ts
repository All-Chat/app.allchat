/* eslint-disable @typescript-eslint/no-explicit-any */
import { fail } from "@/lib/chat-scope";
import { graphFetch } from "@/lib/commerce";
import { decrementUsage, incrementUsage, limitGuard } from "@/lib/limits";
import { getMetaTemplateContext, type MetaTemplateContext } from "@/lib/meta-templates";
import { rightGuard } from "@/lib/rights";
import { addNumbers, groupChange, NUMBER_DAYS, type GroupNumbers } from "@/lib/template-groups";
import TemplateGroup from "@/models/TemplateGroup";

const show = (g: any) => ({ id: g.groupId, name: g.name, description: g.description, templates: g.templates.map((t: any) => ({ id: t.id, name: t.name, language: t.language })) });
const problem = (e: any, what: string) => { console.error("[template groups]", e?.meta || e); return fail(e?.message || what, 502); };

/** The chosen templates with their names. Throws when one is not in this account or already in another group. */
async function chosen(ctx: MetaTemplateContext, ids: unknown, except = "") {
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (!wanted.length) throw new Error("Choose at least one template.");
  const all = new Map<string, any>();
  let after = "";
  for (let page = 0; page < 20; page++) {
    const d: any = await graphFetch(`${ctx.wabaId}/message_templates`, ctx.token, { query: { fields: "id,name,language", limit: "200", ...(after ? { after } : {}) } });
    for (const t of d.data || []) all.set(String(t.id), t);
    after = d.paging?.next ? String(d.paging?.cursors?.after || "") : "";
    if (!after) break;
  }
  if (wanted.some((id) => !all.has(id))) throw new Error("A chosen template is not in your WhatsApp account any more. Please load the page again.");
  const other: any = await TemplateGroup.findOne({ userId: ctx.userId, wabaId: ctx.wabaId, groupId: { $ne: except }, "templates.id": { $in: wanted } }).lean();
  if (other) throw new Error(`"${other.templates.find((t: any) => wanted.includes(t.id)).name}" is already in the group "${other.name}". A template can be in one group only.`);
  return wanted.map((id) => ({ id, name: all.get(id).name, language: all.get(id).language }));
}
const words = (b: any) => ({ name: String(b.name || "").trim(), description: String(b.description || "").trim() });
const wrongWords = (w: { name: string; description: string }) => (!w.name || w.name.length > 256 ? "Write a name for the group, up to 256 letters." : !w.description || w.description.length > 512 ? "Write a description for the group, up to 512 letters." : "");

/** The groups; with ?numbers=1 what Meta counted for them */
export async function GET(req: Request) {
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const { userId, wabaId, token } = auth.ctx;
  const groups: any[] = await TemplateGroup.find({ userId, wabaId }).sort({ createdAt: -1 }).lean();
  if (!new URL(req.url).searchParams.get("numbers")) return Response.json({ success: true, groups: groups.map(show) });
  try {
    const now = Math.floor(Date.now() / 1000), numbers: Record<string, GroupNumbers> = {};
    // Meta takes 10 groups at a time
    for (let i = 0; i < groups.length; i += 10) {
      const query: Record<string, string> = { granularity: "daily", start: String(now - NUMBER_DAYS * 86400), end: String(now), metric_types: "sent,delivered,read,clicked", template_group_ids: `[${groups.slice(i, i + 10).map((g) => g.groupId).join(",")}]`, limit: "500" };
      Object.assign(numbers, addNumbers(await graphFetch(`${wabaId}/template_group_analytics`, token, { query })));
    }
    return Response.json({ success: true, numbers });
  } catch (e) { return problem(e, "Meta did not send the numbers."); }
}

/** Body: { name, description, templates: [ids] }, or { countOn: true } to let Meta count */
export async function POST(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const { userId, wabaId, token } = auth.ctx;
  const b: any = await req.json().catch(() => ({}));
  try {
    if (b.countOn === true) {
      await graphFetch(wabaId, token, { method: "POST", query: { is_enabled_for_insights: "true" } });
      return Response.json({ success: true });
    }
    const w = words(b), wrong = wrongWords(w);
    if (wrong) return fail(wrong);
    const blocked = await limitGuard(userId, "templateGroups");
    if (blocked) return blocked;
    if (await TemplateGroup.exists({ userId, wabaId, name: w.name })) return fail("You already have a group with this name.");
    const templates = await chosen(auth.ctx, b.templates);
    const made = await graphFetch(`${wabaId}/template_groups`, token, { method: "POST", body: { ...w, whatsapp_business_templates: templates.map((t) => t.id) } });
    const group = show(await TemplateGroup.create({ userId, wabaId, groupId: String(made.id), ...w, templates }));
    await incrementUsage(userId, "templateGroups");
    return Response.json({ success: true, group });
  } catch (e) { return problem(e, "Meta did not make the group."); }
}

/** Body: { id, name, description, templates: [ids] } */
export async function PATCH(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const { userId, wabaId, token } = auth.ctx;
  const b: any = await req.json().catch(() => ({}));
  const group: any = await TemplateGroup.findOne({ userId, wabaId, groupId: String(b.id || "") });
  if (!group) return fail("Group not found.", 404);
  const w = words(b), wrong = wrongWords(w);
  if (wrong) return fail(wrong);
  try {
    const templates = await chosen(auth.ctx, b.templates, group.groupId);
    const { add, remove } = groupChange(group.templates.map((t: any) => t.id), templates.map((t) => t.id));
    await graphFetch(group.groupId, token, { method: "POST", body: { ...(w.name !== group.name ? { name: w.name } : {}), description: w.description, ...(add.length ? { add_templates: add } : {}), ...(remove.length ? { remove_templates: remove } : {}) } });
    group.set({ ...w, templates });
    await group.save();
    return Response.json({ success: true, group: show(group) });
  } catch (e) { return problem(e, "Meta did not change the group."); }
}

/** ?id= The templates in it stay */
export async function DELETE(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const { userId, wabaId, token } = auth.ctx;
  const group: any = await TemplateGroup.findOne({ userId, wabaId, groupId: new URL(req.url).searchParams.get("id") || "" });
  if (!group) return fail("Group not found.", 404);
  try {
    // Subcode 33: it is already gone at Meta
    await graphFetch(group.groupId, token, { method: "DELETE" }).catch((e) => { if (e?.meta?.error_subcode !== 33) throw e; });
    await group.deleteOne();
    await decrementUsage(userId, "templateGroups");
    return Response.json({ success: true });
  } catch (e) { return problem(e, "Meta did not delete the group."); }
}
