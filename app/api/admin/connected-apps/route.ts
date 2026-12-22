/* eslint-disable @typescript-eslint/no-explicit-any */
// Admin Panel → Integrations: everything one customer has connected (stores, own AI keys,
// meeting / calendar apps, Google Contacts & Drive, form / automation hooks, REST API keys).
// AllChat platform admin only. GET ?userId=
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { isPlatformAdmin } from "@/lib/platform-admin";
import StoreConnection from "@/models/StoreConnection";
import AiProvider from "@/models/AiProvider";
import MeetingConnection from "@/models/MeetingConnection";
import IntegrationConnection from "@/models/IntegrationConnection";
import ApiKey from "@/models/ApiKey";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const [, session] = await Promise.all([connectDB(), getServerSession(authOptions)]);
  if (!isPlatformAdmin((session?.user as any)?.originalName || session?.user?.name)) return Response.json({ error: "Admin access required" }, { status: 403 });
  const userId = new URL(req.url).searchParams.get("userId") || "";
  if (!mongoose.isValidObjectId(userId)) return Response.json({ error: "Bad userId" }, { status: 400 });

  const [stores, ai, meetings, hooks, apiKeys] = await Promise.all([
    StoreConnection.find({ userId }).select("platform storeName storeUrl enabled status lastError stats events").lean(),
    AiProvider.find({ userId }).select("provider model keyHint enabled lastTestedAt").lean(),
    MeetingConnection.find({ userId }).select("provider accountLabel authorized calendarSync meetingLinks scopes contactsAutoSync contactsLastSyncAt lastError").lean(),
    IntegrationConnection.find({ userId }).select("appId enabled stats").lean(),
    ApiKey.countDocuments({ userId, revokedAt: null }),
  ]);

  const has = (m: any, s: string) => (m.scopes || []).some((x: string) => x.includes(s));
  return Response.json({
    stores: stores.map((s: any) => ({
      platform: s.platform,
      name: s.storeName,
      url: s.storeUrl,
      enabled: s.enabled,
      status: s.status,
      lastError: s.lastError,
      orders: s.stats?.orders || 0,
      messages: s.stats?.messages || 0,
      cartsRecovered: s.stats?.cartsRecovered || 0,
      lastWebhookAt: s.stats?.lastWebhookAt || null,
      messagesOn: Object.values(s.events || {}).filter((e: any) => e?.enabled).length,
    })),
    ai: ai.map((a: any) => ({ provider: a.provider, model: a.model, keyHint: a.keyHint, enabled: a.enabled, lastTestedAt: a.lastTestedAt })),
    meetings: meetings.map((m: any) => ({
      provider: m.provider,
      account: m.accountLabel,
      authorized: m.provider !== "google" || m.authorized,
      calendar: !!m.calendarSync,
      meetingLinks: !!m.meetingLinks,
      contacts: m.provider === "google" && has(m, "contacts"),
      drive: m.provider === "google" && has(m, "drive"),
      contactsAutoSync: !!m.contactsAutoSync,
      contactsLastSyncAt: m.contactsLastSyncAt || null,
      lastError: m.lastError,
    })),
    hooks: hooks.map((h: any) => ({ appId: h.appId, enabled: h.enabled, received: h.stats?.inboundCount || 0, sent: h.stats?.outboundCount || 0, lastStatus: h.stats?.lastStatus || "" })),
    apiKeys,
  });
}
