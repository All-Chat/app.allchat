/* eslint-disable @typescript-eslint/no-explicit-any */
/** WhatsApp Flows of the account: make, change, publish, stop, delete, and read the answers. */
import { fail } from "@/lib/chat-scope";
import { COMMERCE_GRAPH_VERSION, graphFetch } from "@/lib/commerce";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { flowAtMeta } from "@/lib/meta-flow-server";
import { cleanScreens, FLOW_CATEGORIES, metaFlowJson, NAME_LETTERS } from "@/lib/meta-flows";
import { getMetaTemplateContext, type MetaTemplateContext } from "@/lib/meta-templates";
import { rightGuard } from "@/lib/rights";
import MetaFlow from "@/models/MetaFlow";
import MetaFlowAnswer from "@/models/MetaFlowAnswer";

const problem = (e: any, what: string) => { console.error("[flows]", e?.meta || e); return fail(e?.message || what, 502); };
/** Meta takes the flow but lists what is wrong with it */
const wrongIn = (d: any) => (d?.validation_errors?.length ? `Meta found a mistake in the flow: ${d.validation_errors[0].message || d.validation_errors[0].error}` : "");

async function start() {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  const auth = await getMetaTemplateContext();
  return auth.ok ? auth.ctx : fail(auth.message, auth.status);
}

/** All flows, also those made in WhatsApp Manager. ?id= one flow with Meta's preview link, ?answers=<id> its answers, ?answers=all the newest of all flows */
export async function GET(req: Request) {
  const auth = await getMetaTemplateContext();
  if (!auth.ok) return fail(auth.message, auth.status);
  const { ctx } = auth, q = new URL(req.url).searchParams;
  try {
    const answersOf = q.get("answers");
    if (answersOf) {
      const answers: any[] = await MetaFlowAnswer.find({ userId: ctx.userId, ...(answersOf === "all" ? {} : { flowId: answersOf }) }).sort({ createdAt: -1 }).limit(answersOf === "all" ? 5000 : 1000).lean();
      return Response.json({ success: true, answers: answers.map((a) => ({ id: String(a._id), flowId: a.flowId, phone: a.phone, answers: a.answers, at: a.createdAt })) });
    }
    if (q.get("id")) return Response.json({ success: true, preview: (await flowAtMeta(ctx, q.get("id"), ",preview.invalidate(false)")).preview?.preview_url || "" });
    const flows: any[] = [];
    let after = "";
    for (let page = 0; page < 10; page++) {
      const d: any = await graphFetch(`${ctx.wabaId}/flows`, ctx.token, { query: { fields: "id,name,status,categories,validation_errors", limit: "100", ...(after ? { after } : {}) } });
      flows.push(...(d.data || []));
      after = d.paging?.next ? String(d.paging?.cursors?.after || "") : "";
      if (!after) break;
    }
    const [own, counts] = await Promise.all([
      MetaFlow.find({ userId: ctx.userId, wabaId: ctx.wabaId }).lean() as Promise<any[]>,
      MetaFlowAnswer.aggregate([{ $match: { userId: ctx.userId } }, { $group: { _id: "$flowId", n: { $sum: 1 } } }]),
    ]);
    return Response.json({ success: true, flows: flows.map((f) => {
      const mine = own.find((x) => x.flowId === String(f.id));
      return { id: String(f.id), name: f.name, status: f.status, categories: f.categories || [], mistake: wrongIn(f), screens: mine?.screens || null, thanks: mine?.thanks || "", answers: counts.find((c) => c._id === String(f.id))?.n || 0 };
    }) });
  } catch (e) { return problem(e, "Meta did not send your flows."); }
}

async function changeAtMeta(ctx: MetaTemplateContext, id: string, name: string, categories: string[], json: string) {
  await graphFetch(id, ctx.token, { method: "POST", body: { name, categories } });
  const form = new FormData();
  form.append("name", "flow.json");
  form.append("asset_type", "FLOW_JSON");
  form.append("file", new Blob([json], { type: "application/json" }), "flow.json");
  const res = await fetch(`https://graph.facebook.com/${COMMERCE_GRAPH_VERSION}/${id}/assets`, { method: "POST", headers: { Authorization: `Bearer ${ctx.token}` }, body: form });
  const d: any = await res.json().catch(() => ({}));
  if (!res.ok || d.error) throw new Error(d.error?.error_user_msg || d.error?.message || "Meta did not save the flow.");
  return d;
}

/** Body: { id? (a draft to change), name, categories, screens, thanks, publish } */
export async function POST(req: Request) {
  const ctx = await start();
  if (ctx instanceof Response) return ctx;
  const b: any = await req.json().catch(() => ({}));
  const name = String(b.name || "").trim(), categories: string[] = [...new Set<string>((Array.isArray(b.categories) ? b.categories : []).map(String))];
  if (!name || name.length > NAME_LETTERS) return fail(`Write a name for the flow, up to ${NAME_LETTERS} letters.`);
  if (!categories.length || categories.some((c) => !FLOW_CATEGORIES.some(([id]) => id === c))) return fail("Choose at least one category.");
  const screens = cleanScreens(b.screens);
  if (typeof screens === "string") return fail(screens);
  const thanks = String(b.thanks || "").trim().slice(0, 1000), json = JSON.stringify(metaFlowJson(screens));
  try {
    let id = String(b.id || ""), answer: any;
    if (id) {
      if ((await flowAtMeta(ctx, id)).status !== "DRAFT") return fail("Only a draft can be changed. Please make a copy of this flow.");
      if (!(await MetaFlow.exists({ userId: ctx.userId, flowId: id }))) return fail("This flow was made in WhatsApp Manager. Please change it there.");
      answer = await changeAtMeta(ctx, id, name, categories, json);
      await MetaFlow.updateOne({ userId: ctx.userId, flowId: id }, { $set: { name, screens, thanks } });
    } else {
      const blocked = await limitGuard(ctx.userId, "metaFlows");
      if (blocked) return blocked;
      answer = await graphFetch(`${ctx.wabaId}/flows`, ctx.token, { method: "POST", body: { name, categories, flow_json: json } });
      if (!answer?.id) throw new Error("Meta did not make the flow.");
      id = String(answer.id);
      await MetaFlow.create({ userId: ctx.userId, wabaId: ctx.wabaId, flowId: id, name, screens, thanks });
      await incrementUsage(ctx.userId, "metaFlows");
    }
    let warning = wrongIn(answer);
    if (b.publish && !warning) {
      try { await graphFetch(`${id}/publish`, ctx.token, { method: "POST" }); } catch (e: any) { console.error("[flows] publish", e?.meta || e); warning = `Meta did not publish it: ${e?.message}`; }
    }
    // It is saved as a draft either way
    return Response.json({ success: true, id, warning: warning && `The flow is saved as a draft. ${warning}` });
  } catch (e) { return problem(e, "Meta did not save the flow."); }
}

/** Body: { id, action: "publish" | "stop" } */
export async function PATCH(req: Request) {
  const ctx = await start();
  if (ctx instanceof Response) return ctx;
  const b: any = await req.json().catch(() => ({}));
  if (b.action !== "publish" && b.action !== "stop") return fail("Choose what to do.");
  try {
    const flow = await flowAtMeta(ctx, b.id);
    await graphFetch(`${flow.id}/${b.action === "publish" ? "publish" : "deprecate"}`, ctx.token, { method: "POST" });
    return Response.json({ success: true });
  } catch (e) { return problem(e, "Meta did not change the flow."); }
}

/** ?id= Only drafts; answers stay */
export async function DELETE(req: Request) {
  const ctx = await start();
  if (ctx instanceof Response) return ctx;
  try {
    const flow = await flowAtMeta(ctx, new URL(req.url).searchParams.get("id"));
    if (flow.status !== "DRAFT") return fail("Meta only deletes drafts. You can stop this flow instead.");
    await graphFetch(String(flow.id), ctx.token, { method: "DELETE" });
    await MetaFlow.deleteOne({ userId: ctx.userId, flowId: String(flow.id) });
    return Response.json({ success: true });
  } catch (e) { return problem(e, "Meta did not delete the flow."); }
}
