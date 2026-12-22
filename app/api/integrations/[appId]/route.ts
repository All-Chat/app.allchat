/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import IntegrationConnection from "@/models/IntegrationConnection";
import LeadType from "@/models/LeadType";
import Template from "@/models/Template";
import { getPublicBaseUrl } from "@/lib/commerce";
import { sessionUserId } from "@/lib/integrations/api-auth";
import { setupKindFor, EVENT_IDS } from "@/lib/integrations/definitions";
import { isAppBlocked } from "@/lib/integration-access";
import {
  checkOutgoingUrl,
  deliver,
  getOrCreateConnection,
  invalidateConnections,
  randomToken,
  APP_NAMES,
  googleAdsKey,
} from "@/lib/integrations/server";

type Ctx = { params: Promise<{ appId: string }> };

function baseUrl(req: NextRequest) {
  return (getPublicBaseUrl() || req.nextUrl.origin).replace(/\/$/, "");
}

async function view(req: NextRequest, conn: any) {
  const [leadTypes, templates] = await Promise.all([
    LeadType.find({ userId: conn.userId }).select("name").sort({ name: 1 }).lean(),
    Template.find({ userId: conn.userId, status: { $regex: /^approved$/i } }).select("name language category").sort({ name: 1 }).lean(),
  ]);
  return {
    appId: conn.appId,
    kind: setupKindFor(conn.appId),
    enabled: !!conn.enabled,
    inboundUrl: `${baseUrl(req)}/api/integrations/inbound/${conn.token}`,
    signingSecret: conn.signingSecret,
    ...(conn.appId === "google-lead-forms" ? { googleKey: googleAdsKey(conn.signingSecret) } : {}),
    config: {
      url: conn.config?.url || "",
      events: conn.config?.events || [],
      tags: conn.config?.tags || [],
      leadTypeId: conn.config?.leadTypeId || "",
      templateName: conn.config?.templateName || "",
      templateLanguage: conn.config?.templateLanguage || "",
      phoneNumberId: conn.config?.phoneNumberId || "",
      defaultCountryCode: conn.config?.defaultCountryCode || "91",
    },
    stats: conn.stats || {},
    options: {
      leadTypes: (leadTypes as any[]).map((l) => ({ id: String(l._id), name: l.name })),
      templates: (templates as any[]).map((t) => ({ name: t.name, language: t.language, category: t.category })),
    },
  };
}

async function guard(ctx: Ctx) {
  const userId = await sessionUserId();
  if (!userId) return { error: NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 }) };
  const { appId } = await ctx.params;
  const kind = setupKindFor(appId);
  if (!kind || kind === "api") return { error: NextResponse.json({ success: false, message: "Unknown integration" }, { status: 404 }) };
  if (await isAppBlocked(userId, appId))
    return { error: NextResponse.json({ success: false, message: "This app isn't available on your plan. Contact your admin to turn it on." }, { status: 403 }) };
  return { userId, appId, kind };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  const conn = await getOrCreateConnection(g.userId, g.appId);
  return NextResponse.json({ success: true, connection: await view(req, conn) });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  const body = await req.json().catch(() => ({}));
  const conn: any = await getOrCreateConnection(g.userId, g.appId);
  const c = body.config || {};

  if (typeof c.url === "string") {
    const url = c.url.trim();
    if (url) {
      const err = checkOutgoingUrl(url);
      if (err) return NextResponse.json({ success: false, message: err }, { status: 400 });
    }
    conn.config.url = url;
  }
  if (Array.isArray(c.events)) conn.config.events = c.events.filter((e: any) => (EVENT_IDS as string[]).includes(e));
  if (Array.isArray(c.tags)) conn.config.tags = c.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 20);
  for (const key of ["leadTypeId", "templateName", "templateLanguage", "phoneNumberId"]) {
    if (typeof c[key] === "string") conn.config[key] = c[key].trim().slice(0, 200);
  }
  if (typeof c.defaultCountryCode === "string") conn.config.defaultCountryCode = c.defaultCountryCode.replace(/\D/g, "").slice(0, 4);

  if (typeof body.enabled === "boolean") {
    if (body.enabled && (g.kind === "outbound" || g.kind === "notify") && !conn.config.url) {
      return NextResponse.json({ success: false, message: "Add the URL before turning this on" }, { status: 400 });
    }
    if (body.enabled && (g.kind === "outbound" || g.kind === "notify") && !conn.config.events.length) {
      return NextResponse.json({ success: false, message: "Pick at least one event" }, { status: 400 });
    }
    conn.enabled = body.enabled;
  }

  conn.markModified("config");
  await conn.save();
  invalidateConnections(g.userId);
  return NextResponse.json({ success: true, connection: await view(req, conn) });
}

/** { action: "test" } sends a test event; { action: "rotate" } makes a new inbound URL and signing secret. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  const { action } = await req.json().catch(() => ({}));
  const conn: any = await getOrCreateConnection(g.userId, g.appId);

  if (action === "rotate") {
    conn.token = randomToken();
    conn.signingSecret = `whsec_${randomToken(24)}`;
    await conn.save();
    invalidateConnections(g.userId);
    return NextResponse.json({ success: true, connection: await view(req, conn) });
  }

  if (action === "test") {
    if (!conn.config?.url) return NextResponse.json({ success: false, message: "Add the URL first" }, { status: 400 });
    const result = await deliver(conn, "test", {
      message: `Your ${APP_NAMES[g.appId] || g.appId} connection to AllChat works.`,
      name: "Test Contact",
      phone: "919999999999",
    });
    return NextResponse.json(
      { success: result.ok, message: result.ok ? `Test sent (${result.status})` : `Test failed: ${result.error || result.status}` },
      { status: result.ok ? 200 : 502 }
    );
  }

  return NextResponse.json({ success: false, message: "Unknown action" }, { status: 400 });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  await connectDB();
  await IntegrationConnection.deleteOne({ userId: g.userId, appId: g.appId });
  invalidateConnections(g.userId);
  return NextResponse.json({ success: true });
}
