/* eslint-disable @typescript-eslint/no-explicit-any */
/** Google Business Profile: the sign-in with one button, and everything AllChat reads and changes there. Server only. */
import GoogleBusiness from "@/models/GoogleBusiness";
import { connectDB } from "@/lib/mongodb";
import { decryptSecret } from "@/lib/totp";
import { googleAppForUser } from "@/lib/google-oauth";
import {
  specialFromGoogle, specialToGoogle, webLink, weekFromGoogle, weekToGoogle,
  type Category, type Numbers, type Photo, type Place, type Post, type Profile, type Review,
} from "@/lib/google-business-logic";

export const BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";
const INFO = "https://mybusinessbusinessinformation.googleapis.com/v1", OLD = "https://mybusiness.googleapis.com/v4", NUMBERS = "https://businessprofileperformance.googleapis.com/v1", REVIEWS = "https://businessprofilereviews.googleapis.com/v1alpha";

/** connect: sign in (again). waiting: Google has not approved AllChat's project yet. */
export class BusinessError extends Error {
  constructor(message: string, public kind: "connect" | "waiting" | "error" = "error") { super(message); }
}
export const businessFail = (e: unknown) => {
  const known = e instanceof BusinessError, kind = known ? e.kind : "error", late = (e as Error)?.name === "TimeoutError";
  if (kind === "error") console.error("[google business]", (e as Error)?.message);
  return Response.json({ success: false, kind, message: known ? e.message : late ? "Google took too long to answer. Please try again." : "Something went wrong. Please try again." }, { status: kind === "connect" ? 412 : kind === "waiting" ? 503 : 502 });
};

const keys = new Map<string, { token: string; until: number }>();
type Login = { id: string; email: string; refreshEnc: string; appOwnerId: string | null };
export async function loginsOf(userId: string): Promise<Login[]> {
  await connectDB();
  return ((await GoogleBusiness.findOne({ userId }).select("+logins").lean()) as any)?.logins || [];
}
/** Who asks, and with which of the connected Google accounts */
type Who = { userId: string; login: string };
/** A key for about one hour, made from the saved sign-in. */
async function tokenOf(who: Who): Promise<string> {
  const c = (await loginsOf(who.userId)).find((l) => l.id === who.login);
  if (!c) throw new BusinessError("Connect your Google account first.", "connect");
  return tokenFor(c);
}
async function tokenFor(c: Login): Promise<string> {
  const have = keys.get(c.refreshEnc);
  if (have && have.until > Date.now()) return have.token;
  const app = await googleAppForUser({ googleTokens: { appOwnerId: c.appOwnerId } });
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, refresh_token: decryptSecret(c.refreshEnc), grant_type: "refresh_token" }), signal: AbortSignal.timeout(20_000), cache: "no-store" });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) {
    if (["invalid_grant", "unauthorized_client"].includes(d.error)) throw new BusinessError("The connection with Google has ended. Please connect again.", "connect");
    throw new BusinessError("Google did not let AllChat in. Please try again.");
  }
  if (keys.size > 500) keys.clear();
  keys.set(c.refreshEnc, { token: d.access_token, until: Date.now() + Math.max(60, Number(d.expires_in || 3600) - 300) * 1000 });
  return d.access_token;
}

async function google(url: string, token: string, method = "GET", body?: unknown): Promise<any> {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25_000), cache: "no-store" });
  const d: any = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const why = String(d?.error?.message || ""), details: any[] = d?.error?.details || [];
  if (r.status === 401) throw new BusinessError("The connection with Google has ended. Please connect again.", "connect");
  if (r.status === 403 && /insufficient.*scope|SCOPE_INSUFFICIENT/i.test(why + JSON.stringify(details))) throw new BusinessError("Google did not get your permission. Connect again and tick the box on Google's page.", "connect");
  // A project Google has not approved has a quota of 0. A used-up quota looks the same, but names a number above 0.
  const none = /has not been used|is disabled|SERVICE_DISABLED/i.test(why) || (r.status === 429 && details.some((x) => String(x?.metadata?.quota_limit_value) === "0"));
  if (none) throw new BusinessError("Google has not opened this part for AllChat yet. It starts working by itself after Google says yes.", "waiting");
  if (r.status === 429) throw new BusinessError("Too many questions to Google at once. Please wait a minute and try again.");
  const more = details.flatMap((x) => [...(x?.fieldViolations || []).map((f: any) => f.description), ...(x?.errorDetails || []).map((f: any) => f.message), x?.metadata?.message]).filter(Boolean).slice(0, 3).join(" ");
  console.error("[google business]", method, new URL(url).pathname, r.status, why, more);
  if (r.status === 404) throw new BusinessError("Google did not find this. It may have been deleted.");
  throw new BusinessError(`Google did not accept this${more || why ? `: ${(more || why).slice(0, 300)}` : ". Please try again."}`);
}

const ID = /^[\w-]{1,300}$/;
const ok = (id: string) => { if (!ID.test(id)) throw new BusinessError("Not found"); return id; };
export type At = Who & { account: string; place: string };
const old = (a: At) => `${OLD}/accounts/${ok(a.account)}/locations/${ok(a.place)}`;
const http = (u: unknown) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");

const lists = new Map<string, { list: Place[]; until: number }>();
export type Connected = { id: string; email: string; businesses: number; problem: "" | "connect" | "waiting" | "error"; message: string };
/** The businesses of all connected Google accounts. A problem with one account does not hide the others. */
export async function places(userId: string): Promise<{ logins: Connected[]; places: Place[] }> {
  const logins = await loginsOf(userId);
  const found = await Promise.all(logins.map(async (l) => {
    try { return { l, list: await placesOf(l), problem: "" as Connected["problem"], message: "" }; } catch (e) {
      if (!(e instanceof BusinessError)) console.error("[google business] places:", (e as Error)?.message);
      return { l, list: [] as Place[], problem: e instanceof BusinessError ? e.kind : "error" as const, message: e instanceof BusinessError ? e.message : "Something went wrong. Please try again." };
    }
  }));
  // Two accounts can manage the same business: it is shown once
  const all = found.flatMap((f) => f.list).filter((p, i, list) => list.findIndex((x) => x.id === p.id) === i);
  return { logins: found.map((f) => ({ id: f.l.id, email: f.l.email, businesses: f.list.length, problem: f.problem, message: f.message })), places: all };
}
/** All businesses of one Google account. Kept for 5 minutes, because every page asks for them. */
async function placesOf(login: Login): Promise<Place[]> {
  const t = await tokenFor(login), out: Place[] = [], have = lists.get(t);
  if (have && have.until > Date.now()) return have.list;
  const accounts: any[] = (await google("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20", t)).accounts || [];
  for (const a of accounts) {
    let page = "";
    do {
      const p = new URLSearchParams({ readMask: "name,title,storefrontAddress", pageSize: "100", ...(page ? { pageToken: page } : {}) });
      const d = await google(`${INFO}/${a.name}/locations?${p}`, t);
      for (const l of d.locations || []) {
        const id = String(l.name || "").split("/").pop()!;
        if (!out.some((x) => x.id === id)) out.push({ id, login: login.id, account: String(a.name).split("/").pop()!, name: l.title || "Business", address: address(l.storefrontAddress) });
      }
      page = d.nextPageToken || "";
    } while (page && out.length < 500);
  }
  if (lists.size > 500) lists.clear();
  if (out.length) lists.set(t, { list: out, until: Date.now() + 5 * 60_000 });
  return out;
}
const address = (a: any) => [...(a?.addressLines || []), a?.locality, a?.postalCode].filter(Boolean).join(", ");

// ------------------------------ The profile ------------------------------

const READ = "name,title,phoneNumbers,categories,storefrontAddress,websiteUri,regularHours,specialHours,openInfo,profile,metadata,serviceItems";
const MONEY: Record<string, string> = { IN: "INR", US: "USD", GB: "GBP", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", OM: "OMR", BH: "BHD", SG: "SGD", MY: "MYR", AU: "AUD", NZ: "NZD", CA: "CAD", NP: "NPR", LK: "LKR", BD: "BDT", ZA: "ZAR", KE: "KES", NG: "NGN", DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR" };
const price = (m: any) => (m?.units || m?.nanos ? String(Number(m.units || 0) + Number(m.nanos || 0) / 1e9) : "");
const category = (c: any): Category => ({ id: String(c?.name || "").replace(/^categories\//, ""), label: c?.displayName || "" });
const currencyOf = (l: any) => (l.serviceItems || []).find((s: any) => s.price?.currencyCode)?.price.currencyCode || MONEY[l.storefrontAddress?.regionCode] || "";
const isWhatsApp = (name: unknown) => /whatsapp/i.test(String(name || ""));

/** Google's name for the WhatsApp link of this business. Empty when it does not offer one for this kind of business. */
async function whatsappField(place: string, t: string): Promise<string> {
  let page = "";
  for (let i = 0; i < 5; i++) {
    const d = await google(`${INFO}/attributes?${new URLSearchParams({ parent: `locations/${place}`, pageSize: "200", ...(page ? { pageToken: page } : {}) })}`, t);
    const hit = (d.attributeMetadata || []).find((a: any) => isWhatsApp(a.parent) && a.valueType === "URL" && !a.deprecated);
    if (hit) return hit.parent;
    if (!(page = d.nextPageToken || "")) break;
  }
  return "";
}

export async function profile(at: At): Promise<Profile> {
  const t = await tokenOf(at), place = ok(at.place);
  const [l, field, set] = await Promise.all([
    google(`${INFO}/locations/${place}?readMask=${READ}`, t),
    whatsappField(place, t).catch(() => ""),
    google(`${INFO}/locations/${place}/attributes`, t).catch(() => ({})),
  ]);
  const items: any[] = l.serviceItems || [];
  return {
    name: l.title || "", address: address(l.storefrontAddress), region: l.storefrontAddress?.regionCode || "", phone: l.phoneNumbers?.primaryPhone || "", phones: l.phoneNumbers?.additionalPhones || [],
    website: l.websiteUri || "", about: l.profile?.description || "", category: l.categories?.primaryCategory ? category(l.categories.primaryCategory) : null, more: (l.categories?.additionalCategories || []).map(category),
    hasHours: !!l.regularHours?.periods?.length, week: weekFromGoogle(l.regularHours?.periods || []), special: specialFromGoogle(l.specialHours?.specialHourPeriods || []),
    closedForNow: l.openInfo?.status === "CLOSED_TEMPORARILY", closedForGood: l.openInfo?.status === "CLOSED_PERMANENTLY",
    services: items.filter((s) => s.freeFormServiceItem).map((s) => ({ name: s.freeFormServiceItem.label?.displayName || "", note: s.freeFormServiceItem.label?.description || "", price: price(s.price) })),
    fixedServices: items.filter((s) => !s.freeFormServiceItem).length, canServices: !!l.metadata?.canModifyServiceList, currency: currencyOf(l),
    reviewLink: http(l.metadata?.newReviewUri), mapsId: String(l.metadata?.placeId || ""), mapsLink: http(l.metadata?.mapsUri), pending: !!l.metadata?.hasPendingEdits, verified: !!l.metadata?.hasVoiceOfMerchant,
    whatsapp: { can: !!field, link: (set.attributes || []).find((a: any) => isWhatsApp(a.name))?.uriValues?.[0]?.uri || "" },
  };
}

/** Kinds of business Google knows, by the start of the name. */
export async function categories(at: At, q: string, region: string): Promise<Category[]> {
  const clean = q.replace(/["\\]/g, "").trim().slice(0, 60);
  if (clean.length < 2) return [];
  const p = new URLSearchParams({ regionCode: /^[A-Z]{2}$/.test(region) ? region : "IN", languageCode: "en", filter: `displayName=${clean}`, pageSize: "20", view: "BASIC" });
  return ((await google(`${INFO}/categories?${p}`, await tokenOf(at))).categories || []).map(category);
}

const bad = (message: string): never => { throw new BusinessError(message); };
const catId = (id: unknown) => (/^gcid:[\w-]{1,100}$/.test(String(id)) ? `categories/${id}` : bad("Choose the category from the list."));

/** Saves one part of the profile. Only that part is sent, so nothing else changes. */
export async function saveProfile(at: At, part: string, v: any): Promise<void> {
  const place = ok(at.place);
  let mask = "", body: any = {};
  if (part === "about") {
    const s = String(v.about ?? "").trim();
    if (s.length > 750) bad("Google takes 750 letters at most.");
    mask = "profile"; body = { profile: { description: s } };
  } else if (part === "contact") {
    const site = webLink(v.website), phone = String(v.phone || "").trim(), more = (Array.isArray(v.phones) ? v.phones : []).map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 2);
    if (site === null) bad("This website address is not right.");
    if (!phone && more.length) bad("Fill in the first phone number.");
    for (const n of [phone, ...more]) if (n && !/^\+?[\d\s()-]{6,20}$/.test(n)) bad(`This phone number is not right: ${n}`);
    // Without a number the field stays as it is: Google needs a first number when it changes this part
    mask = `websiteUri${phone ? ",phoneNumbers" : ""}`; body = { websiteUri: site, ...(phone ? { phoneNumbers: { primaryPhone: phone, additionalPhones: more } } : {}) };
  } else if (part === "hours") {
    const periods = weekToGoogle(v.week);
    if (typeof periods === "string") return bad(periods);
    if (!periods.length) bad("Open at least one day. If you are closed for some time, use \"Closed for now\".");
    mask = "regularHours"; body = { regularHours: { periods } };
  } else if (part === "special") {
    const list = specialToGoogle(v.special);
    if (typeof list === "string") return bad(list);
    mask = "specialHours"; body = { specialHours: { specialHourPeriods: list } };
  } else if (part === "status") {
    mask = "openInfo.status"; body = { openInfo: { status: v.closed ? "CLOSED_TEMPORARILY" : "OPEN" } };
  } else if (part === "categories") {
    const more = [...new Set((Array.isArray(v.more) ? v.more : []).slice(0, 9).map(catId))].filter((x) => x !== `categories/${v.category}`);
    mask = "categories"; body = { categories: { primaryCategory: { name: catId(v.category) }, additionalCategories: more.map((name) => ({ name })) } };
  } else if (part === "whatsapp") {
    const digits = String(v.number || "").replace(/\D/g, "");
    if (digits && (digits.length < 8 || digits.length > 15)) bad("Write the WhatsApp number with the country code, for example 919876543210.");
    const t = await tokenOf(at), name = await whatsappField(place, t);
    if (!name) return bad("Google does not offer a WhatsApp button for this kind of business.");
    await google(`${INFO}/locations/${place}/attributes?attributeMask=${encodeURIComponent(name)}`, t, "PATCH", { name: `locations/${place}/attributes`, attributes: digits ? [{ name, uriValues: [{ uri: `https://wa.me/${digits}` }] }] : [] });
    return;
  } else if (part === "services") {
    const list = (Array.isArray(v.services) ? v.services : []).slice(0, 100).map((s: any) => ({ name: String(s?.name || "").trim(), note: String(s?.note || "").trim(), price: String(s?.price || "").replace(/,/g, "").trim() })).filter((s: any) => s.name || s.note || s.price);
    for (const s of list) {
      if (!s.name || s.name.length > 140) bad("Every service needs a name of 140 letters at most.");
      if (s.note.length > 250) bad(`The text of "${s.name}" is too long. The most is 250 letters.`);
      if (s.price && !/^\d{1,9}(\.\d{1,2})?$/.test(s.price)) bad(`The price of "${s.name}" is not right.`);
    }
    const now = await google(`${INFO}/locations/${place}?readMask=${READ}`, await tokenOf(at)), items: any[] = now.serviceItems || [], currency = currencyOf(now), main = now.categories?.primaryCategory?.name;
    if (!main) return bad("Choose the category of your business first.");
    const before = (n: string) => items.find((i) => i.freeFormServiceItem?.label?.displayName === n);
    mask = "serviceItems";
    // Services from Google's own list are kept as they are
    body = { serviceItems: [...items.filter((i) => !i.freeFormServiceItem), ...list.map((s: any) => ({
      ...(s.price && currency ? { price: { currencyCode: currency, units: String(Math.trunc(Number(s.price))), nanos: Math.round((Number(s.price) % 1) * 100) * 10_000_000 } } : {}),
      freeFormServiceItem: { category: before(s.name)?.freeFormServiceItem.category || main, label: { displayName: s.name, ...(s.note ? { description: s.note } : {}), languageCode: before(s.name)?.freeFormServiceItem.label.languageCode || "en" } },
    }))] };
  } else return bad("Not found");
  await google(`${INFO}/locations/${place}?updateMask=${encodeURIComponent(mask)}`, await tokenOf(at), "PATCH", body);
}

// ------------------------------ Posts and photos ------------------------------

export async function posts(at: At): Promise<Post[]> {
  const d = await google(`${old(at)}/localPosts?pageSize=50`, await tokenOf(at));
  return (d.localPosts || []).map((p: any) => ({ id: String(p.name).split("/").pop(), type: p.topicType || "STANDARD", text: p.summary || "", title: p.event?.title || "", state: p.state || "", at: p.createTime || "", when: p.scheduledTime || "", photo: http(p.media?.[0]?.googleUrl || p.media?.[0]?.thumbnailUrl), link: http(p.searchUrl) }));
}
export const addPost = async (at: At, post: Record<string, unknown>, photo?: string) => { await google(`${old(at)}/localPosts`, await tokenOf(at), "POST", { ...post, ...(photo ? { media: [{ mediaFormat: "PHOTO", sourceUrl: photo }] } : {}) }); };
export const deletePost = async (at: At, id: string) => { await google(`${old(at)}/localPosts/${ok(id)}`, await tokenOf(at), "DELETE"); };

export async function photos(at: At): Promise<Photo[]> {
  const t = await tokenOf(at), out: Photo[] = [];
  let page = "";
  do {
    const d = await google(`${old(at)}/media?pageSize=100${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, t);
    for (const m of d.mediaItems || []) if (m.mediaFormat !== "VIDEO") out.push({ id: String(m.name).split("/").pop()!, url: http(m.thumbnailUrl || m.googleUrl), category: m.locationAssociation?.category || "ADDITIONAL", at: m.createTime || "", views: Number(m.insights?.viewCount || 0) });
    page = d.nextPageToken || "";
  } while (page && out.length < 500);
  return out;
}
export const PHOTO_KINDS = ["COVER", "PROFILE", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "TEAMS", "FOOD_AND_DRINK", "MENU", "ADDITIONAL"];
export const addPhoto = async (at: At, category: string, link: string) => { await google(`${old(at)}/media`, await tokenOf(at), "POST", { mediaFormat: "PHOTO", locationAssociation: { category: PHOTO_KINDS.includes(category) ? category : "ADDITIONAL" }, sourceUrl: link }); };
export const deletePhoto = async (at: At, id: string) => { await google(`${old(at)}/media/${ok(id)}`, await tokenOf(at), "DELETE"); };

// ------------------------------ How many people found and used it ------------------------------

const SHOWN = ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"];
const COUNTED: [string, string, string[]][] = [["seen", "Saw your business", SHOWN], ["calls", "Tapped Call", ["CALL_CLICKS"]], ["ways", "Asked for directions", ["BUSINESS_DIRECTION_REQUESTS"]], ["site", "Opened your website", ["WEBSITE_CLICKS"]], ["chat", "Tapped message", ["MESSAGING_CLICKS"]]];
const DAY = 86400_000;
/** 28 days against the 28 days before. Google's numbers are a few days behind. */
export async function numbers(at: At, now = Date.now()): Promise<Numbers> {
  const last = now - 4 * DAY, first = last - 55 * DAY, middle = last - 27 * DAY, p = new URLSearchParams();
  COUNTED.flatMap((c) => c[2]).forEach((m) => p.append("dailyMetrics", m));
  for (const [k, x] of [["start_date", first], ["end_date", last]] as const) { const d = new Date(x); p.set(`dailyRange.${k}.year`, String(d.getUTCFullYear())); p.set(`dailyRange.${k}.month`, String(d.getUTCMonth() + 1)); p.set(`dailyRange.${k}.day`, String(d.getUTCDate())); }
  const d = await google(`${NUMBERS}/locations/${ok(at.place)}:fetchMultiDailyMetricsTimeSeries?${p}`, await tokenOf(at));
  const rows: any[] = (d.multiDailyMetricTimeSeries || []).flatMap((x: any) => x.dailyMetricTimeSeries || []), start = Math.floor(middle / DAY) * DAY;
  return COUNTED.map(([id, label, metrics]) => {
    let a = 0, b = 0;
    for (const r of rows) if (metrics.includes(r.dailyMetric)) for (const v of r.timeSeries?.datedValues || []) { const n = Number(v.value || 0); if (Date.UTC(v.date.year, v.date.month - 1, v.date.day) >= start) a += n; else b += n; }
    return { id, label, now: a, before: b };
  });
}
/** The words people typed, over the last 3 full months. few: Google only tells that it was fewer than this. */
export async function searchWords(at: At, now = new Date()): Promise<{ word: string; count: number; few: boolean }[]> {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1)), to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const p = new URLSearchParams({ "monthlyRange.start_month.year": String(from.getUTCFullYear()), "monthlyRange.start_month.month": String(from.getUTCMonth() + 1), "monthlyRange.end_month.year": String(to.getUTCFullYear()), "monthlyRange.end_month.month": String(to.getUTCMonth() + 1), pageSize: "100" });
  const d = await google(`${NUMBERS}/locations/${ok(at.place)}/searchkeywords/impressions/monthly?${p}`, await tokenOf(at));
  return (d.searchKeywordsCounts || []).map((k: any) => ({ word: k.searchKeyword, count: Number(k.insightsValue?.value || k.insightsValue?.threshold || 0), few: !k.insightsValue?.value })).sort((a: any, b: any) => Number(a.few) - Number(b.few) || b.count - a.count).slice(0, 12);
}

// ------------------------------ Reviews (Business Profile Reviews API, v1alpha: Google may still change it) ------------------------------

export async function reviews(at: Who & { place: string }, page = ""): Promise<{ reviews: Review[]; next: string; total: number; average: number }> {
  const t = await tokenOf(at), base = `${REVIEWS}/locations/${ok(at.place)}`;
  const p = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc", ...(page ? { pageToken: page } : {}) });
  const [d, sum] = await Promise.all([google(`${base}/reviews?${p}`, t), google(`${base}/reviewSummary`, t).catch(() => ({}))]);
  return {
    next: d.nextPageToken || "", total: Number(sum.reviewCount ?? d.totalSize ?? 0), average: Number(sum.averageRating || 0),
    reviews: (d.reviews || []).map((r: any) => ({
      id: String(r.reviewId || String(r.name).split("/").pop()), name: r.reviewer?.displayName || "Google user", photo: http(r.reviewer?.profilePhotoUri),
      stars: Number(r.starRating) || 0, text: r.comment || "", at: r.createTime || r.updateTime || "", reply: r.reviewReply?.comment || "", replyState: r.reviewReply?.reviewReplyState || "", url: http(r.reviewReplyUrl),
    })),
  };
}
export async function answerReview(at: Who & { place: string }, review: string, answer: string) {
  await google(`${REVIEWS}/locations/${ok(at.place)}/reviews/${ok(review)}/reply`, await tokenOf(at), answer ? "PATCH" : "DELETE", answer ? { comment: answer } : undefined);
}
