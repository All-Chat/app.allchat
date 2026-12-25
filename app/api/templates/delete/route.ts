/* eslint-disable @typescript-eslint/no-explicit-any */
import { rightGuard } from "@/lib/rights";
import { NextResponse } from "next/server";
import Template from "@/models/Template";
import { decrementUsage } from "@/lib/limits";
import { META_GRAPH, findOwnTemplate, getMetaTemplateContext, metaErrorMessage } from "@/lib/meta-templates";
import { withActivity } from "@/lib/activity-route";

export const runtime = "nodejs";

/**
 * Delete one template (one language version) from Meta, then from our database.
 * Query: ?id=<Meta template id>&name=<template name>
 */
async function handleDELETE(req: Request) {
  const forbidden = await rightGuard("templates");
  if (forbidden) return forbidden;
  try {
    const auth = await getMetaTemplateContext();
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const { ctx } = auth;

    const { searchParams } = new URL(req.url);
    const id = (searchParams.get("id") || "").trim();
    const name = (searchParams.get("name") || "").trim();
    if (!id || !name) {
      return NextResponse.json({ success: false, message: "Template id and name are required." }, { status: 400 });
    }

    const found = await findOwnTemplate(ctx, name, id);
    if (!found.ok) return NextResponse.json({ success: false, message: found.message }, { status: found.status });

    // hsm_id limits the delete to this language version; without it Meta deletes every language of the name.
    const params = new URLSearchParams({ name, hsm_id: id });
    const res = await fetch(`${META_GRAPH}/${ctx.wabaId}/message_templates?${params}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${ctx.token}` },
    });
    const data = await res.json();
    if (!res.ok || data?.success === false) {
      return NextResponse.json(
        { success: false, message: metaErrorMessage(data, "Meta could not delete this template.") },
        { status: 400 },
      );
    }

    const removed = await Template.deleteMany({ userId: ctx.userId, metaTemplateId: id });
    // Only templates created here were counted against the plan limit.
    if (removed.deletedCount > 0) await decrementUsage(ctx.userId, "templates");

    return NextResponse.json({ success: true, message: "Template deleted from Meta." });
  } catch (err: any) {
    console.error("Template delete error:", err);
    return NextResponse.json({ success: false, message: err?.message || "Internal server error" }, { status: 500 });
  }
}

export const DELETE = withActivity("template_deleted", (ok, data, req) => { const n = new URL(req.url).searchParams.get("name") || "a template"; return ok ? `Deleted template ${n}` : `Couldn't delete template ${n}: ${data?.message || data?.error || "error"}`; }, handleDELETE);
