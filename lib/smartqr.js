// Server helpers for Smart QR (validation, ownership, logging).
import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import SmartQR from "@/models/SmartQR";
import SmartQREvent from "@/models/SmartQREvent";

export const hash = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");

const ALPHA = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newSlug(len = 7) {
  const bytes = crypto.randomBytes(len);
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHA[bytes[i] % ALPHA.length];
  return s;
}

export const json = (data, status = 200) => NextResponse.json(data, { status });
export const fail = (error, status = 400) => NextResponse.json({ success: false, error }, { status });

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const SAFE_URL = /^(https?:\/\/|mailto:|tel:|sms:|smsto:|upi:\/\/|geo:)/i;
const LOGO_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PAGES = ["clean", "dark", "warm", "bold", "mint"];

export function cleanUrl(u) {
  let url = str(u, 2000);
  if (!url) return "";
  if (!SAFE_URL.test(url)) {
    if (/^[\w-]+(\.[\w-]+)+/.test(url)) url = "https://" + url;
    else return "";
  }
  return url;
}

/** Turn whatever the browser sent into a safe Smart QR document. */
export function sanitize(body = {}) {
  const out = {};
  if ("name" in body) out.name = str(body.name, 80);
  if ("tagline" in body) out.tagline = str(body.tagline, 160);
  if ("greeting" in body) out.greeting = str(body.greeting, 80);
  if ("logo" in body) {
    const logo = typeof body.logo === "string" ? body.logo : "";
    out.logo = logo && LOGO_RE.test(logo) && logo.length < 400_000 ? logo : "";
  }
  if (body.theme) {
    out.theme = {
      color: COLOR_RE.test(body.theme.color) ? body.theme.color : "#0f5e46",
      page: PAGES.includes(body.theme.page) ? body.theme.page : "clean",
    };
  }
  if (Array.isArray(body.links)) {
    out.links = body.links
      .slice(0, 20)
      .map((l, i) => ({
        id: str(l.id, 20).replace(/[^\w-]/g, "") || `l${i}`,
        type: str(l.type, 20) || "link",
        label: str(l.label, 60),
        sub: str(l.sub, 80),
        url: cleanUrl(l.url),
        enabled: l.enabled !== false,
      }))
      .filter((l) => l.url);
  }
  if (body.stamp) {
    const s = body.stamp;
    out.stamp = {
      enabled: !!s.enabled,
      total: Math.min(12, Math.max(3, parseInt(s.total) || 5)),
      reward: str(s.reward, 80) || "A reward on us",
      cooldownHours: Math.min(168, Math.max(0, Number(s.cooldownHours) || 0)),
    };
    const g = s.geo || {};
    const lat = Number(g.lat), lng = Number(g.lng);
    const geoOk = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
    out.stamp.geo = {
      enabled: !!g.enabled && geoOk,
      lat: geoOk ? lat : undefined,
      lng: geoOk ? lng : undefined,
      radius: Math.min(2000, Math.max(30, parseInt(g.radius) || 150)),
    };
    const linkIds = new Set((out.links || body.links || []).map((l) => String(l.id || "")));
    out.stamp.tasks = Array.isArray(s.tasks)
      ? s.tasks.slice(0, 10).map((t, i) => ({
          id: str(t.id, 20).replace(/[^\w-]/g, "") || `t${i}`,
          linkId: str(t.linkId, 20),
          label: str(t.label, 60) || "Follow us",
          enabled: t.enabled !== false,
        })).filter((t) => t.linkId && linkIds.has(t.linkId))
      : [];
    out.stamp.taskVerify = s.taskVerify === "staff" ? "staff" : "auto";
    out.stamp.counter = {
      enabled: !!s.counter?.enabled,
      mode: s.counter?.mode === "onetime" ? "onetime" : "rotating",
      digits: Math.min(8, Math.max(4, parseInt(s.counter?.digits) || 4)),
    };
  }
  if (body.design && typeof body.design === "object") {
    const d = { ...body.design };
    delete d.logoImg;
    out.design = JSON.stringify(d).length < 5000 ? d : {};
  }
  return out;
}

/** Fields anyone who scans may see. */
export function publicView(qr) {
  return {
    slug: qr.slug,
    name: qr.name,
    tagline: qr.tagline || "",
    greeting: qr.greeting || "",
    logo: qr.logo || "",
    theme: qr.theme || {},
    links: (qr.links || []).filter((l) => l.enabled).map((l) => ({ id: l.id, type: l.type, label: l.label, sub: l.sub, url: l.url })),
    stamp: qr.stamp?.enabled
      ? {
          enabled: true, total: qr.stamp.total, reward: qr.stamp.reward, cooldownHours: qr.stamp.cooldownHours,
          needsLocation: !!qr.stamp.geo?.enabled, needsCode: !!qr.stamp.counter?.enabled,
          codeMode: qr.stamp.counter?.mode || "rotating", codeDigits: qr.stamp.counter?.digits || 4,
          tasks: (qr.stamp.tasks || []).filter((t) => t.enabled && (qr.links || []).some((l) => l.id === t.linkId && l.enabled)).map((t) => ({ id: t.id, linkId: t.linkId, label: t.label })),
          taskVerify: qr.stamp.taskVerify || "auto",
        }
      : { enabled: false },
    active: qr.active !== false,
  };
}

/** Full view for the owner. */
export function ownerView(qr) {
  const o = qr.toObject ? qr.toObject({ flattenMaps: true }) : qr;
  return {
    ...publicView(o),
    id: String(o._id),
    links: (o.links || []).map((l) => ({ id: l.id, type: l.type, label: l.label, sub: l.sub, url: l.url, enabled: l.enabled !== false })),
    stamp: {
      enabled: !!o.stamp?.enabled,
      total: o.stamp?.total ?? 5,
      reward: o.stamp?.reward || "",
      cooldownHours: o.stamp?.cooldownHours ?? 20,
      geo: { enabled: !!o.stamp?.geo?.enabled, lat: o.stamp?.geo?.lat ?? null, lng: o.stamp?.geo?.lng ?? null, radius: o.stamp?.geo?.radius ?? 150 },
      tasks: (o.stamp?.tasks || []).map((t) => ({ id: t.id, linkId: t.linkId, label: t.label, enabled: t.enabled !== false })),
      taskVerify: o.stamp?.taskVerify || "auto",
      counter: { enabled: !!o.stamp?.counter?.enabled, mode: o.stamp?.counter?.mode || "rotating", digits: o.stamp?.counter?.digits || 4 },
    },
    design: o.design || {},
    stats: o.stats || {},
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

const validSlug = (s) => typeof s === "string" && /^[A-Za-z0-9]{4,16}$/.test(s);

export async function loadQR(slug) {
  await connectDB();
  if (!validSlug(slug)) return null;
  return SmartQR.findOne({ slug });
}

/** The logged-in user, or null. */
export async function currentUser() {
  const session = await getServerSession(authOptions);
  const u = session?.user;
  if (!u?.id) return null;
  return { id: String(u.id), tenantId: u.parentTenantId || u.tenantId || null };
}

/** Load a Smart QR that belongs to the logged-in user. */
export async function loadOwned(slug) {
  const user = await currentUser();
  if (!user) return { error: fail("Please log in", 401) };
  const qr = await loadQR(slug);
  if (!qr || qr.userId !== user.id) return { error: fail("Smart QR not found", 404) };
  return { qr, user };
}

export const today = () => new Date().toISOString().slice(0, 10);

export const NOT_BACK_DAYS = 21;
export function customerStatus(c, now = Date.now()) {
  const days = c.lastVisit ? (now - new Date(c.lastVisit).getTime()) / 86400000 : 0;
  if (days > NOT_BACK_DAYS) return "notback";
  if ((c.visits || 0) >= 3) return "regular";
  return "new";
}

export const VISIT_GAP_HOURS = 4;
export const validVisitor = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v);

export function deviceOf(req) {
  const ua = req.headers.get("user-agent") || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iPhone";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Macintosh|Mac OS/i.test(ua)) return "Mac";
  return "Other";
}

/** Write one activity row. Never lets a logging error break the page. */
export async function logEvent(data) {
  try {
    await SmartQREvent.create(data);
  } catch (err) {
    console.error("SMARTQR LOG:", err?.message);
  }
}

/* ---------------- in-shop checks ---------------- */

/** Metres between two GPS points. */
export function distanceMeters(a, b) {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}

export const COUNTER_PERIOD = 120; // seconds each counter code stays valid on screen
export const newCounterSecret = () => crypto.randomBytes(20).toString("hex");

/** Code for a time window (like an authenticator app). */
export function counterCode(secret, at = Date.now(), digits = 4) {
  const win = Math.floor(at / 1000 / COUNTER_PERIOD);
  const h = crypto.createHmac("sha256", secret).update(String(win)).digest();
  const n = h.readBigUInt64BE(0) % BigInt(10 ** digits);
  return String(n).padStart(digits, "0");
}

/** Random one-time code with the chosen number of digits. */
export function randomCode(digits = 4) {
  let s = "";
  const b = crypto.randomBytes(digits);
  for (let i = 0; i < digits; i++) s += String(b[i] % 10);
  return s;
}

/** Accept the code on screen now, or the one just before it (customer was slow). */
export function counterCodeOk(secret, code, digits = 4) {
  code = String(code || "");
  if (!secret || code.length !== digits || !/^\d+$/.test(code)) return false;
  const now = Date.now();
  return [0, 1].some((k) => crypto.timingSafeEqual(Buffer.from(counterCode(secret, now - k * COUNTER_PERIOD * 1000, digits)), Buffer.from(code)));
}
