/**
 * The yearly plans (Basic, Growth, Pro) and what each one includes. Client-safe (no DB imports).
 * The admin can change prices and contents in Admin Panel → Plans; these are the starting values.
 */
import { openLimit, type LimitResource, type LimitValue } from "@/lib/limitResources";

type Feature = { id: string; label: string; category?: string; links: string[]; limits: LimitResource[]; reports?: string[] };

/** Parts of the site a plan can include. Without it the pages are locked and the limits are 0. */
export const PLAN_FEATURES: Feature[] = [
  { id: "schedule", label: "Campaign scheduling", links: [], limits: ["scheduledCampaigns"] },
  { id: "qr", label: "Smart QR", links: ["/smart-qr/create", "/smart-qr"], limits: ["smartQrs"] },
  { id: "widget", label: "Website button", links: ["/web-widget"], limits: ["webWidgets"] },
  { id: "downloads", label: "Downloadable reports", links: [], limits: [], reports: ["loadSheet", "generateReport", "downloadExcel"] },
  { id: "drip", label: "Drip campaigns", category: "Drip Campaigns", links: ["/drip-campaigns/create", "/drip-campaigns", "/drip-campaigns/reports"], limits: ["dripCampaigns"] },
  { id: "ai", label: "AI chatbot", links: ["/agents"], limits: ["aiAgents", "aiSources", "aiSocialReplies", "aiVoiceNotes"] },
  { id: "appointments", label: "Appointments", category: "Appointments", links: ["/appointments"], limits: ["appointments"] },
  { id: "sheets", label: "Google Sheets", category: "Sheets", links: ["/dashboard/google-sheet-manager", "/dashboard/sheet-sync-list", "/dashboard/sheet-sync-campaign", "/dashboard/sheet-sync-campaign/list", "/dashboard/sheet-sync-reports"], limits: ["sheetSyncs", "sheetCampaigns"] },
  { id: "metaLeads", label: "Meta leads", category: "Lead Ads", links: ["/lead-ads", "/lead-ads/forms", "/lead-ads/settings"], limits: ["leadWhatsApp"] },
  { id: "pipeline", label: "Lead pipeline", category: "Leads", links: ["/lead-management", "/calendar"], limits: ["leadTypes", "leadAlerts"] },
  { id: "segments", label: "Segments", category: "Segments", links: ["/segments/create", "/segments"], limits: ["segments"] },
  { id: "links", label: "Link shortener", links: ["/links"], limits: ["shortLinks"] },
  { id: "loyalty", label: "Loyalty points", links: ["/loyalty"], limits: ["loyaltyMembers"] },
  { id: "tickets", label: "Tickets", links: ["/tickets"], limits: ["tickets"] },
  { id: "quotes", label: "Quotations", links: ["/quotations"], limits: ["quotations"] },
  { id: "greviews", label: "Google reviews", links: ["/google-reviews"], limits: ["googleReplies"] },
  { id: "gbusiness", label: "Google Business", links: ["/google-business", "/google-business/profile", "/google-business/posts", "/google-business/photos", "/google-business/compare"], limits: ["googleAccounts", "googleChanges", "googlePosts", "googlePhotos", "googleCompare"] },
  { id: "abtest", label: "Campaign test (A/B)", links: ["/campaigns/ab-test"], limits: ["abTests"] },
  { id: "waforms", label: "Forms inside WhatsApp", links: [], limits: ["whatsappForms"] },
  { id: "autoshare", label: "Share chats in the team", links: [], limits: ["autoShare"] },
  { id: "phoneapp", label: "Phone app with alerts", links: ["/phone-app"], limits: ["phoneDevices"] },
  { id: "teamrights", label: "Rights per team member", links: [], limits: ["teamRights"] },
  { id: "repeat", label: "Repeating campaigns", links: ["/campaigns/repeat"], limits: ["repeatCampaigns"] },
  { id: "apps", label: "Integrations", links: ["/integrations"], limits: [] },
  { id: "telegram", label: "Telegram", category: "Telegram", links: ["/telegram", "/telegram/broadcasts", "/telegram/broadcasts/reports", "/telegram/settings"], limits: ["telegramBroadcasts", "telegramReplies"] },
  { id: "shop", label: "E-commerce", category: "E-commerce", links: ["/ecommerce/products/list", "/ecommerce/categories/list", "/ecommerce/catalogues/list", "/ecommerce/templates", "/ecommerce/whatsapp", "/ecommerce/orders", "/stores"], limits: ["products", "categories", "catalogues", "storeConnections", "storeMessages"] },
  { id: "social", label: "Social media", category: "Social Media", links: ["/social/accounts", "/social/publish", "/social/calendar", "/social/inbox", "/social/comments", "/social/insights"], limits: ["socialAccounts", "socialPosts", "socialReplies", "commentWorkflows"] },
  { id: "ads", label: "Meta ads", category: "Meta Ads", links: ["/meta-ads", "/meta-ads/create", "/meta-ads/performance", "/meta-ads/results", "/meta-ads/billing"], limits: ["metaAdCampaigns"] },
];

export type PlanId = "basic" | "growth" | "pro";
/** How long a plan can be bought for, in months */
export const TERMS = [3, 6, 12] as const;
export const TERM_NAME: Record<number, string> = { 3: "3 months", 6: "6 months", 12: "1 year" };
/** price3 / price6: 0 = the same price a month as the yearly plan. logins and numbers are totals, with the owner. workflows / tags: -1 = no limit. price: rupees a year, before GST. */
export type Plan = {
  id: PlanId; name: string; price: number; price3: number; price6: number; line: string; points: string[]; badge: string; on: boolean;
  logins: number; numbers: number; workflows: number; tags: number; features: string[];
};

const GROWTH = ["schedule", "qr", "widget", "downloads"];
export const DEFAULT_PLANS: Plan[] = [
  {
    id: "basic", name: "Basic", price: 6000, price3: 0, price6: 0, line: "For small businesses starting out", badge: "", on: true, logins: 1, numbers: 1, workflows: 0, tags: 0, features: [],
    points: ["1 WhatsApp number, 1 login", "Live chat and contacts", "Message templates", "Bulk campaigns", "Delivery, read and reply reports", "Email support"],
  },
  {
    id: "growth", name: "Growth", price: 12000, price3: 0, price6: 0, line: "For businesses that want more leads", badge: "Best to start", on: true, logins: 2, numbers: 1, workflows: 5, tags: 5, features: GROWTH,
    points: ["Everything in Basic, plus:", "2 team logins", "Campaign scheduling", "5 workflows and 5 tags", "Smart QR and website button", "Downloadable reports"],
  },
  {
    id: "pro", name: "Pro", price: 30000, price3: 0, price6: 0, line: "For teams that want full automation", badge: "", on: true, logins: 3, numbers: 1, workflows: -1, tags: -1, features: PLAN_FEATURES.map((f) => f.id),
    points: ["Everything in Growth, plus:", "3 team logins", "Drip campaigns", "AI chatbot and appointments", "Google Sheets and Meta leads", "Lead pipeline, advanced workflows"],
  },
];

/** What this plan costs for so many months, in full rupees before GST. */
export function termPrice(p: Pick<Plan, "price" | "price3" | "price6">, months: number): number {
  if (months === 3) return p.price3 || Math.round(p.price / 4);
  if (months === 6) return p.price6 || Math.round(p.price / 2);
  return p.price;
}

/** The free demo of a new signup: every page can be opened, but only what Basic has can be used. */
export const TRIAL_ID = "trial";
/** autopay: new plans and demos are paid by Razorpay by themselves when they are due (lib/autopay.ts) */
export type SignupRules = { on: boolean; days: number; minMonths: number; autopay: boolean };
export const DEFAULT_RULES: SignupRules = { on: true, days: 7, minMonths: 3, autopay: true };
export const mergeRules = (saved: unknown): SignupRules => ({ ...DEFAULT_RULES, ...((saved && typeof saved === "object" ? saved : {}) as Partial<SignupRules>) });

/** Checks the rules typed by the admin. Returns them, or what is wrong. */
export function cleanRules(raw: Record<string, unknown>): SignupRules | string {
  const n = (v: unknown) => (v === "" || v === null || v === undefined ? NaN : Number(v));
  const days = n(raw.days), minMonths = n(raw.minMonths);
  if (!Number.isInteger(days) || days < 1 || days > 90) return "Enter how many days the free demo lasts, from 1 to 90";
  if (!(TERMS as readonly number[]).includes(minMonths)) return "Choose the shortest time a plan can be bought for";
  return { on: raw.on !== false, days, minMonths, autopay: raw.autopay !== false };
}

/** The default plans with what the admin changed. */
export function mergePlans(saved: unknown): Plan[] {
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, Partial<Plan>>;
  return DEFAULT_PLANS.map((p) => ({ ...p, ...(s[p.id] || {}), id: p.id }));
}

/** Checks a plan typed by the admin. Returns the plan, or what is wrong. */
export function cleanPlan(raw: Record<string, unknown>, id: PlanId): Plan | string {
  const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const whole = (v: unknown, min: number, max: number) => (v !== "" && v !== null && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : null);
  const name = text(raw.name, 30);
  const price = whole(raw.price, 1, 5_00_000);
  const logins = whole(raw.logins, 1, 500), numbers = whole(raw.numbers, 1, 100), workflows = whole(raw.workflows, -1, 10_000), tags = whole(raw.tags, -1, 10_000);
  const price3 = raw.price3 === "" || raw.price3 === undefined ? 0 : whole(raw.price3, 0, 5_00_000), price6 = raw.price6 === "" || raw.price6 === undefined ? 0 : whole(raw.price6, 0, 5_00_000);
  const points = (Array.isArray(raw.points) ? raw.points : []).map((p) => text(p, 80)).filter(Boolean).slice(0, 12);
  if (!name || !/^[\x20-\x7e]+$/.test(name)) return "Enter the plan name in English letters";
  if (price === null) return "Enter the price as a full amount from ₹1 to ₹5,00,000";
  if (price3 === null || price6 === null) return "Enter the prices for 3 and 6 months as full amounts, or leave them empty";
  if (logins === null) return "Enter how many logins, 1 or more";
  if (numbers === null) return "Enter how many WhatsApp numbers, 1 or more";
  if (workflows === null || tags === null) return "Enter how many workflows and tags, or tick “No limit”";
  if (!points.length) return "Write at least one line about what is included";
  const ids = Array.isArray(raw.features) ? raw.features : [];
  return { id, name, price, price3, price6, line: text(raw.line, 80), badge: text(raw.badge, 20), points, on: raw.on !== false, logins, numbers, workflows, tags, features: PLAN_FEATURES.map((f) => f.id).filter((f) => ids.includes(f)) };
}

const NONE: LimitValue = { max: 0, period: "total" };
const FREE: LimitValue = { max: -1, period: "unlimited" };
const total = (n: number): LimitValue => (n < 0 ? FREE : { max: n, period: "total" });

/** Every limit a plan decides about. The others stay as the admin set them. */
export function planLimits(p: Plan): Partial<Record<LimitResource, LimitValue>> {
  const out: Partial<Record<LimitResource, LimitValue>> = { workflows: total(p.workflows), tags: total(p.tags), whatsappNumbers: total(p.numbers) };
  for (const f of PLAN_FEATURES) for (const l of f.limits) out[l] = p.features.includes(f.id) ? openLimit(l) : NONE;
  return out;
}

type Access = { hiddenSidebarLinks?: string[]; removedSidebarLinks?: string[]; hiddenReportActions?: string[] };
/** The user's menu and report buttons with this plan: what it includes opens, the rest is locked. Other choices of the admin stay. */
export function planAccessLists(p: Plan, user: Access) {
  const parts = [
    ...PLAN_FEATURES.map((f) => ({ in: p.features.includes(f.id), lock: f.category ? [`category:${f.category}`] : f.links, all: [...f.links, ...(f.category ? [`category:${f.category}`] : [])] })),
    { in: p.workflows !== 0, lock: ["/workflows"], all: ["/workflows"] },
    { in: p.tags !== 0, lock: ["/tags"], all: ["/tags"] },
  ];
  const mine = new Set(parts.flatMap((x) => x.all));
  const open = new Set(parts.filter((x) => x.in).flatMap((x) => x.all));
  const removed = (user.removedSidebarLinks || []).filter((l) => !open.has(l));
  const hidden = [...(user.hiddenSidebarLinks || []).filter((l) => !mine.has(l)), ...parts.filter((x) => !x.in).flatMap((x) => x.lock)].filter((l) => !removed.includes(l));
  const reports = PLAN_FEATURES.flatMap((f) => f.reports || []);
  const openReports = PLAN_FEATURES.filter((f) => p.features.includes(f.id)).flatMap((f) => f.reports || []);
  return {
    hiddenSidebarLinks: [...new Set(hidden)],
    removedSidebarLinks: removed,
    hiddenReportActions: [...(user.hiddenReportActions || []).filter((r) => !reports.includes(r)), ...reports.filter((r) => !openReports.includes(r))],
  };
}
