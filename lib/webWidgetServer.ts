/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

/** Logged-in user for the widget API (owner = the user who created it, like Smart QR). */
export async function widgetUser() {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  if (!u?.id) return null;
  return { id: String(u.id), tenantId: u.parentTenantId || u.tenantId || null };
}

export const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** Short, URL-safe public id, e.g. "k3x9q2mv7a". */
export function newPublicId() {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(10);
  let s = "";
  for (const b of bytes) s += abc[b % abc.length];
  return s;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** What the dashboard gets back for one widget. */
export function ownerView(w: any) {
  const o = typeof w?.toObject === "function" ? w.toObject({ flattenMaps: true }) : w;
  const daily: Record<string, number> = o.stats?.daily || {};
  const days: { date: string; clicks: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ date: d, clicks: daily[d] || 0 });
  }
  return {
    id: String(o._id),
    publicId: o.publicId,
    name: o.name,
    numberId: o.numberId || "",
    phone: o.phone || "",
    businessName: o.businessName || "",
    message: o.message || "",
    buttonText: o.buttonText || "",
    color: o.color,
    position: o.position,
    greeting: o.greeting || "",
    greetingDelay: o.greetingDelay ?? 3,
    hoursNote: o.hoursNote || "",
    showOnMobile: o.showOnMobile !== false,
    showOnDesktop: o.showOnDesktop !== false,
    desktopQr: o.desktopQr !== false,
    enabled: o.enabled !== false,
    stats: {
      clicks: o.stats?.clicks || 0,
      mobile: o.stats?.mobile || 0,
      desktop: o.stats?.desktop || 0,
      today: daily[today()] || 0,
      week: days.reduce((n, d) => n + d.clicks, 0),
      days,
      lastClickAt: o.stats?.lastClickAt || null,
    },
    lastSeenAt: o.lastSeenAt || null,
    lastSeenHost: o.lastSeenHost || "",
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}
