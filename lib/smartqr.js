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
const FIELD_TYPES = ["text", "number", "email", "date", "select"];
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
  if (body.sections && typeof body.sections === "object") {
    const b = body.sections;
    out.sections = { header: b.header !== false, stamp: b.stamp !== false, bonus: b.bonus !== false, links: b.links !== false };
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
    out.stamp.restart = s.restart !== false;
    out.stamp.winMessage = str(s.winMessage, 160) || "Show this screen at the counter to collect your gift.";
    const mode = (v, d) => (["required", "optional", "hidden"].includes(v) ? v : d);
    const f = s.form || {};
    out.stamp.form = {
      name: mode(f.name, "required"),
      phone: mode(f.phone, "optional"),
      custom: Array.isArray(f.custom)
        ? f.custom.slice(0, 8).map((x, i) => ({
            id: str(x.id, 20).replace(/[^\w-]/g, "") || `f${i}`,
            label: str(x.label, 60) || `Question ${i + 1}`,
            type: FIELD_TYPES.includes(x.type) ? x.type : "text",
            options: Array.isArray(x.options) ? x.options.map((o) => str(o, 40)).filter(Boolean).slice(0, 12) : [],
            required: !!x.required,
          }))
        : [],
    };
    out.stamp.gifts = Array.isArray(s.gifts)
      ? s.gifts.slice(0, 8).map((g, i) => {
          const img = typeof g.image === "string" ? g.image : "";
          return {
            id: str(g.id, 20).replace(/[^\w-]/g, "") || `g${i}`,
            name: str(g.name, 40) || `Gift ${i + 1}`,
            image: img && LOGO_RE.test(img) && img.length < 200_000 ? img : "",
            canWin: g.canWin !== false,
            weight: Math.min(100, Math.max(1, parseInt(g.weight) || 10)),
          };
        })
      : [];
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
    sections: {
      header: qr.sections?.header !== false,
      stamp: qr.sections?.stamp !== false,
      bonus: qr.sections?.bonus !== false,
      links: qr.sections?.links !== false,
    },
    links: (qr.links || []).filter((l) => l.enabled).map((l) => ({ id: l.id, type: l.type, label: l.label, sub: l.sub, url: l.url })),
    stamp: qr.stamp?.enabled
      ? {
          enabled: true, total: qr.stamp.total, reward: qr.stamp.reward, cooldownHours: qr.stamp.cooldownHours,
          needsLocation: !!qr.stamp.geo?.enabled, needsCode: !!qr.stamp.counter?.enabled,
          codeMode: qr.stamp.counter?.mode || "rotating", codeDigits: qr.stamp.counter?.digits || 4,
          tasks: (qr.stamp.tasks || []).filter((t) => t.enabled && (qr.links || []).some((l) => l.id === t.linkId && l.enabled)).map((t) => ({ id: t.id, linkId: t.linkId, label: t.label })),
          taskVerify: qr.stamp.taskVerify || "auto",
          winMessage: qr.stamp.winMessage || "Show this screen at the counter to collect your gift.",
          restart: qr.stamp.restart !== false,
          form: formOf(qr.stamp),
          // Only name + picture: whether a gift can really be won is the shop's secret.
          gifts: (qr.stamp.gifts || []).map((g) => ({ id: g.id, name: g.name, image: g.image || "" })),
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
      winMessage: o.stamp?.winMessage || "Show this screen at the counter to collect your gift.",
      restart: o.stamp?.restart !== false,
      form: formOf(o.stamp || {}),
      gifts: (o.stamp?.gifts || []).map((g) => ({ id: g.id, name: g.name, image: g.image || "", canWin: g.canWin !== false, weight: g.weight || 10 })),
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

/* ---------------- gift wheel ---------------- */

/** Pick a gift on the server, using only gifts the shop allows to be won and their chances. */
export function drawGift(gifts = []) {
  const pool = gifts.filter((g) => g.canWin !== false && (g.weight || 0) > 0);
  if (!pool.length) return null;
  const total = pool.reduce((a, g) => a + g.weight, 0);
  let r = (crypto.randomInt(0, 1_000_000) / 1_000_000) * total;
  for (const g of pool) {
    r -= g.weight;
    if (r < 0) return g;
  }
  return pool[pool.length - 1];
}

/* ---------------- customer details form ---------------- */

export function formOf(stamp = {}) {
  const f = stamp.form || {};
  return {
    name: f.name || "required",
    phone: f.phone || "optional",
    custom: (f.custom || []).map((x) => ({ id: x.id, label: x.label, type: x.type || "text", options: x.options || [], required: !!x.required })),
  };
}

/** Has this customer already given their details? (older customers: a name counts) */
export const hasDetails = (c) => !!(c?.detailsAt || c?.name);

/**
 * Check and save the details the shop asks for (name, phone, own questions).
 * Returns an error message, or null when everything needed is there.
 */
export function applyDetails(stamp, c, body = {}) {
  const f = formOf(stamp);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  const phone = typeof body.phone === "string" ? body.phone.replace(/[^\d+]/g, "").slice(0, 16) : "";
  const extra = body.extra && typeof body.extra === "object" ? body.extra : {};
  const done = hasDetails(c); // check BEFORE saving the new name
  if (name && f.name !== "hidden") c.name = name;
  if (phone && f.phone !== "hidden") c.phone = phone;
  if (done) return null; // already filled in once
  if (f.name === "required" && !c.name) return "Please enter your name";
  if (f.phone === "required" && !c.phone) return "Please enter your phone number";
  if (phone && phone.replace(/\D/g, "").length < 7) return "Please check your phone number";
  const answers = {};
  for (const q of f.custom) {
    let v = extra[q.id];
    v = typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, 200) : "";
    if (!v) {
      if (q.required) return `Please answer: ${q.label}`;
      continue;
    }
    if (q.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `Please check: ${q.label}`;
    if (q.type === "number" && !/^-?\d+(\.\d+)?$/.test(v)) return `Please enter a number: ${q.label}`;
    if (q.type === "select" && q.options.length && !q.options.includes(v)) return `Please choose: ${q.label}`;
    answers[q.id] = v;
  }
  for (const [k, v] of Object.entries(answers)) c.extra.set(k, v);
  c.detailsAt = new Date();
  return null;
}

/** One card per customer and they already got their reward? Then no more stamps. */
export const cardFinished = (stamp, c) => (stamp?.restart === false || !!c?.noNewCard) && (c?.rewardsRedeemed || 0) > 0;
