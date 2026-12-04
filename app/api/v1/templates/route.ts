/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import Template from "@/models/Template";
import { apiUserId, UNAUTHORIZED } from "@/lib/integrations/api-auth";

/** GET /api/v1/templates: approved templates the account can send. */
export async function GET(req: Request) {
  const userId = await apiUserId(req);
  if (!userId) return UNAUTHORIZED();
  const templates = await Template.find({ userId, status: { $regex: /^approved$/i } })
    .select("name language category components")
    .sort({ name: 1 })
    .lean();
  return NextResponse.json({
    success: true,
    templates: (templates as any[]).map((t) => {
      const body = (t.components || []).find((c: any) => String(c.type).toUpperCase() === "BODY")?.text || "";
      const variables = new Set((body.match(/\{\{\s*\d+\s*\}\}/g) || []) as string[]).size;
      return { name: t.name, language: t.language, category: t.category, body, variables };
    }),
  });
}
