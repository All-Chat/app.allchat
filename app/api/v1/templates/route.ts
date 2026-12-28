/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import Template from "@/models/Template";
import { apiUserId, logged } from "@/lib/integrations/api-auth";
import { gateway } from "@/lib/integrations/api-gateway";

/** Sends a new template to Meta */
export { gateway as POST };

/** GET /api/v1/templates: approved templates the account can send. ?all=1 every template, with status and parts */
export const GET = logged(async (req: Request) => {
  const userId = await apiUserId(req);
  if (typeof userId !== "string") return userId;
  const all = new URL(req.url).searchParams.get("all") === "1";
  const templates = await Template.find({ userId, ...(all ? {} : { status: { $regex: /^approved$/i } }) })
    .select("name language category components status metaTemplateId")
    .sort({ name: 1 })
    .lean();
  return NextResponse.json({
    success: true,
    templates: (templates as any[]).map((t) => {
      const body = (t.components || []).find((c: any) => String(c.type).toUpperCase() === "BODY")?.text || "";
      const variables = new Set((body.match(/\{\{\s*\d+\s*\}\}/g) || []) as string[]).size;
      return { id: t.metaTemplateId || null, name: t.name, language: t.language, category: t.category, body, variables, ...(all ? { status: t.status, components: t.components || [] } : {}) };
    }),
  });
});
