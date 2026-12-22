/* eslint-disable @typescript-eslint/no-explicit-any */
/** Meta Marketing API: campaigns, ad sets, ads and their numbers. */
import { promises as fs } from "fs";
import { graph, graphAll, MetaError } from "@/lib/meta-social";
import { isSocialName, socialMediaPath } from "@/lib/social-media-store";

/** Currencies Meta stores without cents. Everything else is in 1/100. */
const NO_CENTS = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);
export const toMinor = (amount: number, currency: string) => Math.round(amount * (NO_CENTS.has(currency) ? 1 : 100));
export const fromMinor = (v: any, currency: string) => (v == null || v === "" ? null : Number(v) / (NO_CENTS.has(currency) ? 1 : 100));

export const OBJECTIVES = {
  OUTCOME_TRAFFIC: { label: "Traffic", optimization: "LINK_CLICKS", hint: "Send people to your website" },
  OUTCOME_AWARENESS: { label: "Awareness", optimization: "REACH", hint: "Show your ad to as many people as possible" },
  OUTCOME_ENGAGEMENT: { label: "Engagement", optimization: "POST_ENGAGEMENT", hint: "Get more likes, comments and shares" },
  OUTCOME_LEADS: { label: "Leads", optimization: "LEAD_GENERATION", hint: "Collect leads with an instant form" },
} as const;
export type Objective = keyof typeof OBJECTIVES;

export const CTAS = ["LEARN_MORE", "SHOP_NOW", "SIGN_UP", "BOOK_TRAVEL", "CONTACT_US", "DOWNLOAD", "GET_OFFER", "GET_QUOTE", "SUBSCRIBE", "APPLY_NOW", "ORDER_NOW", "WHATSAPP_MESSAGE"];

/** Action types counted as "results / conversions". */
const RESULT_ACTIONS = [
  "lead",
  "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead",
  "offsite_conversion.fb_pixel_purchase",
  "purchase",
  "complete_registration",
  "onsite_conversion.messaging_conversation_started_7d",
];

const INSIGHT_FIELDS = "spend,impressions,reach,clicks,inline_link_clicks,ctr,cpc,cpm,frequency,actions";

export function readInsights(row: any) {
  const actions: any[] = row?.actions || [];
  const conversions = actions.filter((a) => RESULT_ACTIONS.includes(a.action_type)).reduce((s, a) => s + Number(a.value || 0), 0);
  const leads = actions.filter((a) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped").reduce((s, a) => s + Number(a.value || 0), 0);
  const spend = Number(row?.spend || 0);
  return {
    spend,
    impressions: Number(row?.impressions || 0),
    reach: Number(row?.reach || 0),
    clicks: Number(row?.clicks || 0),
    linkClicks: Number(row?.inline_link_clicks || 0),
    ctr: Number(row?.ctr || 0),
    cpc: Number(row?.cpc || 0),
    cpm: Number(row?.cpm || 0),
    frequency: Number(row?.frequency || 0),
    conversions,
    leads,
    costPerResult: conversions ? spend / conversions : 0,
  };
}

export const DATE_PRESETS = ["today", "yesterday", "last_7d", "last_14d", "last_30d", "this_month", "last_month", "maximum"];

export async function listCampaigns(actId: string, token: string, datePreset = "last_30d", currency = "USD") {
  const rows = await graphAll(`/${actId}/campaigns`, {
    token,
    params: {
      fields: `id,name,objective,status,effective_status,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time,created_time,insights.date_preset(${datePreset}){${INSIGHT_FIELDS}}`,
      limit: 100,
      filtering: [{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "IN_PROCESS", "WITH_ISSUES", "CAMPAIGN_PAUSED", "PENDING_REVIEW", "DISAPPROVED", "PREAPPROVED", "PENDING_BILLING_INFO", "ADSET_PAUSED"] }],
    },
  });
  return rows.map((c: any) => ({
    id: c.id,
    name: c.name,
    objective: c.objective,
    status: c.status,
    effectiveStatus: c.effective_status,
    dailyBudget: fromMinor(c.daily_budget, currency),
    lifetimeBudget: fromMinor(c.lifetime_budget, currency),
    budgetRemaining: fromMinor(c.budget_remaining, currency),
    startTime: c.start_time || null,
    stopTime: c.stop_time || null,
    createdTime: c.created_time,
    metrics: readInsights(c.insights?.data?.[0]),
  }));
}

export async function accountDaily(actId: string, token: string, datePreset = "last_30d") {
  const rows = await graphAll(`/${actId}/insights`, { token, params: { fields: INSIGHT_FIELDS, date_preset: datePreset, time_increment: 1, limit: 100 } }, 400);
  return rows.map((r: any) => ({ date: r.date_start, ...readInsights(r) }));
}

export async function accountBreakdown(actId: string, token: string, datePreset: string, breakdown: "publisher_platform" | "age" | "gender" | "platform_position" | "region") {
  const rows = await graphAll(`/${actId}/insights`, { token, params: { fields: INSIGHT_FIELDS, date_preset: datePreset, breakdowns: breakdown, limit: 100 } });
  return rows.map((r: any) => ({ key: r[breakdown], ...readInsights(r) }));
}

/** Meta's own plain-language reading of a targeting spec, e.g. "Location: India: Yamunanagar (+25 km) Haryana". */
export async function targetingSentences(actId: string, token: string, targeting: any): Promise<{ title: string; lines: string[] }[]> {
  const r = await graph(`/${actId}/targetingsentencelines`, { token, params: { targeting_spec: targeting } });
  return (r.targetingsentencelines || []).map((x: any) => ({
    title: String(x.content || "").replace(/:\s*$/, ""),
    lines: (x.children || []).map((c: any) => String(c)),
  }));
}

/** Where a campaign's ads were actually shown, by state / region. */
export async function campaignRegions(campaignId: string, token: string, datePreset = "last_30d") {
  const rows = await graphAll(`/${campaignId}/insights`, { token, params: { fields: "spend,impressions,reach,clicks", breakdowns: "region", date_preset: datePreset, limit: 100 } }, 200);
  return rows
    .map((r: any) => ({ region: r.region, spend: Number(r.spend || 0), impressions: Number(r.impressions || 0), reach: Number(r.reach || 0), clicks: Number(r.clicks || 0) }))
    .filter((r) => r.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions);
}

export async function campaignAds(campaignId: string, token: string, datePreset = "last_30d") {
  const rows = await graphAll(`/${campaignId}/ads`, {
    token,
    params: { fields: `id,name,status,effective_status,creative{thumbnail_url,title,body},adset{name},insights.date_preset(${datePreset}){${INSIGHT_FIELDS}}`, limit: 100 },
  });
  return rows.map((a: any) => ({
    id: a.id,
    name: a.name,
    status: a.status,
    effectiveStatus: a.effective_status,
    thumbnail: a.creative?.thumbnail_url || "",
    title: a.creative?.title || "",
    body: a.creative?.body || "",
    adsetName: a.adset?.name || "",
    metrics: readInsights(a.insights?.data?.[0]),
  }));
}

// ------------------------------- Create ---------------------------------

export type CreateCampaignInput = {
  name: string;
  objective: Objective;
  specialAdCategories?: string[];
  budgetType: "daily" | "lifetime";
  budget: number;
  startTime?: string;
  endTime?: string;
  audience: {
    countries: string[];
    /** Any Meta location: country, region, city, zip (PIN code), neighborhood, subcity, geo_market. */
    locations?: TargetLocation[];
    ageMin: number;
    ageMax: number;
    genders: number[]; // [] = all, 1 = men, 2 = women
    interests: { id: string; name: string }[];
    locales?: { key: number; name: string }[];
    /** Let Meta reach people beyond the chosen age / gender / interests when it expects better results. */
    advantageAudience?: boolean;
  };
  placements: { automatic: boolean; facebook: string[]; instagram: string[] };
  creative: {
    pageId: string;
    instagramId?: string;
    imageUrl: string;
    primaryText: string;
    headline: string;
    description?: string;
    link?: string;
    cta: string;
    leadFormId?: string;
    /** Added to the link, e.g. utm_source=facebook&utm_medium=paid */
    urlTags?: string;
  };
};

export type TargetLocation = {
  key: string;
  type: "country" | "region" | "city" | "zip" | "neighborhood" | "subcity" | "geo_market" | string;
  name: string;
  /** Cities: 10–80 km around the city. Custom (pinned) locations: 1–80 km. */
  radius?: number;
  exclude?: boolean;
  /** Custom (pinned) locations only. */
  lat?: number;
  lng?: number;
  /** Country the place is in (from the search), used to avoid overlapping a whole country. */
  countryCode?: string;
};

/** Country of a location: from the search, or the "IN:" prefix of a PIN code key. */
const countryOf = (l: TargetLocation) => (l.countryCode || (l.type === "zip" ? String(l.key).split(":")[0] : "")).toUpperCase();

/**
 * Meta adds locations together, so "India + Yamunanagar" means all of India.
 * When a place inside a country is included, the whole country is dropped.
 */
export function dropOverlappingCountries(countries: string[], locs: TargetLocation[]) {
  const inside = new Set(locs.filter((l) => !l.exclude && l.type !== "country" && l.type !== "custom").map(countryOf).filter(Boolean));
  return countries.filter((c) => !inside.has(c.toUpperCase()));
}

const GEO_FIELD: Record<string, string> = {
  region: "regions",
  city: "cities",
  zip: "zips",
  neighborhood: "neighborhoods",
  subcity: "subcities",
  geo_market: "geo_markets",
};
/** Meta accepts 17–80 km around a city (10–50 miles). */
const RADII = [17, 20, 25, 30, 40, 50, 60, 70, 80];

/** Turns a list of locations into Meta's geo_locations shape. */
function geoSpec(list: TargetLocation[], countries: string[] = []) {
  const geo: any = {};
  const cc = Array.from(new Set([...countries, ...list.filter((l) => l.type === "country").map((l) => l.key)]));
  if (cc.length) geo.countries = cc;
  for (const l of list) {
    if (l.type === "custom") {
      const lat = Number(l.lat);
      const lng = Number(l.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      (geo.custom_locations ||= []).push({
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        radius: Math.max(1, Math.min(80, Math.round(Number(l.radius) || 5))),
        distance_unit: "kilometer",
      });
      continue;
    }
    const field = GEO_FIELD[l.type];
    if (!field) continue;
    const item: any = { key: l.key };
    if (l.type === "city") {
      const r = Number(l.radius) || 25;
      item.radius = RADII.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
      item.distance_unit = "kilometer";
    }
    (geo[field] ||= []).push(item);
  }
  return geo;
}

async function imageBytes(url: string) {
  const m = url.match(/\/api\/meta\/media\/([^/?#]+)$/);
  if (m && isSocialName(m[1])) return fs.readFile(socialMediaPath(m[1]));
  const r = await fetch(url);
  if (!r.ok) throw new MetaError("Could not download the ad image.");
  return Buffer.from(await r.arrayBuffer());
}

export function buildTargeting(input: CreateCampaignInput) {
  const a = input.audience;
  const locs = (a.locations || []).filter((l) => l?.key && l?.type);
  const included = locs.filter((l) => !l.exclude);
  const countries = dropOverlappingCountries(a.countries || [], included);
  const geo = geoSpec(included, countries);
  if (!Object.keys(geo).length) throw new MetaError("Choose at least one place to show the ad (country, state, city or PIN code).");
  const excluded = geoSpec(locs.filter((l) => l.exclude));
  const advantage = !!a.advantageAudience;
  const t: any = {
    geo_locations: geo,
    age_min: Math.max(18, Math.min(65, a.ageMin || 18)),
    age_max: Math.max(18, Math.min(65, a.ageMax || 65)),
    targeting_automation: { advantage_audience: advantage ? 1 : 0 },
  };
  if (Object.keys(excluded).length) t.excluded_geo_locations = excluded;
  // With Advantage+ audience Meta treats age as a suggestion and needs the max at 65 and the min at most 25
  if (advantage) {
    t.age_max = 65;
    t.age_min = Math.min(t.age_min, 25);
  }
  if (a.locales?.length) t.locales = a.locales.map((l) => Number(l.key)).filter((n) => Number.isFinite(n)).slice(0, 50);
  if (a.genders?.length === 1) t.genders = a.genders;
  if (a.interests?.length) t.flexible_spec = [{ interests: a.interests.map((i) => ({ id: i.id, name: i.name })) }];
  if (!input.placements.automatic) {
    const pubs: string[] = [];
    if (input.placements.facebook.length) {
      pubs.push("facebook");
      t.facebook_positions = input.placements.facebook;
    }
    if (input.placements.instagram.length) {
      pubs.push("instagram");
      t.instagram_positions = input.placements.instagram;
    }
    if (!pubs.length) throw new MetaError("Choose at least one placement.");
    t.publisher_platforms = pubs;
  }
  return t;
}

/** Campaign → ad set → creative → ad, all PAUSED. If any step fails the campaign is removed again. */
export async function createFullCampaign(actId: string, token: string, currency: string, input: CreateCampaignInput) {
  const obj = OBJECTIVES[input.objective];
  if (!obj) throw new MetaError("Choose an objective.");
  if (!input.name?.trim()) throw new MetaError("Give the campaign a name.");
  if (!(input.budget > 0)) throw new MetaError("Enter a budget.");
  if (input.budgetType === "lifetime" && !input.endTime) throw new MetaError("A lifetime budget needs an end date.");
  if (input.objective === "OUTCOME_LEADS" && !input.creative.leadFormId) throw new MetaError("Choose an instant form for a Leads campaign.");
  if (input.objective !== "OUTCOME_LEADS" && !input.creative.link) throw new MetaError("Add the website link people go to.");
  if (!input.creative.imageUrl) throw new MetaError("Add an image for the ad.");

  const targeting = buildTargeting(input);
  const budgetField = input.budgetType === "daily" ? "daily_budget" : "lifetime_budget";
  const status = "PAUSED";

  const campaign = await graph(`/${actId}/campaigns`, {
    token,
    method: "POST",
    body: {
      name: input.name.trim(),
      objective: input.objective,
      status,
      special_ad_categories: input.specialAdCategories?.length ? input.specialAdCategories : [],
      [budgetField]: toMinor(input.budget, currency),
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    },
  });

  try {
    const adsetBody: any = {
      name: `${input.name.trim()} · Ad set`,
      campaign_id: campaign.id,
      billing_event: "IMPRESSIONS",
      optimization_goal: obj.optimization,
      targeting,
      status,
      start_time: input.startTime || undefined,
      end_time: input.endTime || undefined,
    };
    if (input.objective === "OUTCOME_LEADS") {
      adsetBody.promoted_object = { page_id: input.creative.pageId };
      adsetBody.destination_type = "ON_AD";
    }
    if (input.objective === "OUTCOME_ENGAGEMENT") adsetBody.destination_type = "ON_POST";
    const adset = await graph(`/${actId}/adsets`, { token, method: "POST", body: adsetBody });

    // Read back what Meta actually saved, so the person sees the real delivery locations
    let confirmed: { title: string; lines: string[] }[] = [];
    try {
      const saved = await graph(`/${adset.id}`, { token, params: { fields: "targeting" } });
      confirmed = await targetingSentences(actId, token, saved.targeting || targeting);
    } catch {
      /* not critical */
    }

    const bytes = await imageBytes(input.creative.imageUrl);
    const img = await graph(`/${actId}/adimages`, { token, method: "POST", body: { bytes: bytes.toString("base64") } });
    const hash = (Object.values(img.images || {})[0] as any)?.hash;
    if (!hash) throw new MetaError("Meta did not accept the ad image.");

    const c = input.creative;
    const link = input.objective === "OUTCOME_LEADS" ? c.link || "https://fb.me/" : c.link;
    const cta: any = { type: c.cta || "LEARN_MORE", value: input.objective === "OUTCOME_LEADS" ? { lead_gen_form_id: c.leadFormId } : { link } };
    const spec: any = {
      page_id: c.pageId,
      link_data: { image_hash: hash, link, message: c.primaryText, name: c.headline, description: c.description || undefined, call_to_action: cta },
    };
    const urlTags = String(c.urlTags || "").replace(/^[?&]+/, "").trim();
    if (c.instagramId) spec.instagram_user_id = c.instagramId;
    const creative = await graph(`/${actId}/adcreatives`, {
      token,
      method: "POST",
      body: { name: `${input.name.trim()} · Creative`, object_story_spec: spec, url_tags: input.objective !== "OUTCOME_LEADS" && urlTags ? urlTags.slice(0, 500) : undefined },
    });

    const ad = await graph(`/${actId}/ads`, {
      token,
      method: "POST",
      body: { name: `${input.name.trim()} · Ad`, adset_id: adset.id, creative: { creative_id: creative.id }, status },
    });
    return { campaignId: campaign.id, adsetId: adset.id, creativeId: creative.id, adId: ad.id, confirmed };
  } catch (e) {
    await graph(`/${campaign.id}`, { token, method: "DELETE" }).catch(() => {});
    throw e;
  }
}

/** Audience size, roughly how many people a day the budget reaches, and the account's minimum daily budget. */
export async function estimateReach(actId: string, token: string, input: CreateCampaignInput, currency = "INR") {
  const obj = OBJECTIVES[input.objective] || OBJECTIVES.OUTCOME_TRAFFIC;
  const spec = buildTargeting(input);
  const [r, acc, sentences] = await Promise.all([
    graph(`/${actId}/delivery_estimate`, { token, params: { optimization_goal: obj.optimization, targeting_spec: spec } }),
    graph(`/${actId}`, { token, params: { fields: "min_daily_budget" } }).catch(() => ({})),
    targetingSentences(actId, token, spec).catch(() => []),
  ]);
  const d = r.data?.[0] || {};

  // daily_outcomes_curve: what a given daily spend (minor units) reaches. Pick the point nearest our daily budget.
  let daily: { reach: number; impressions: number; results: number } | null = null;
  const curve: any[] = d.daily_outcomes_curve || [];
  if (curve.length && input.budget > 0) {
    const days = input.budgetType === "lifetime" && input.endTime ? Math.max(1, Math.ceil((new Date(input.endTime).getTime() - new Date(input.startTime || Date.now()).getTime()) / 86400000)) : 1;
    const want = toMinor(input.budgetType === "lifetime" ? input.budget / days : input.budget, currency);
    const p = curve.reduce((best, x) => (Math.abs(Number(x.spend) - want) < Math.abs(Number(best.spend) - want) ? x : best), curve[0]);
    daily = { reach: Math.round(Number(p.reach) || 0), impressions: Math.round(Number(p.impressions) || 0), results: Math.round(Number(p.actions) || 0) };
  }
  return {
    lower: d.estimate_mau_lower_bound || 0,
    upper: d.estimate_mau_upper_bound || 0,
    ready: !!d.estimate_ready,
    daily,
    minDailyBudget: fromMinor((acc as any).min_daily_budget, currency),
    sentences,
    /** Countries left out because a place inside them was chosen (Meta would otherwise target the whole country). */
    droppedCountries: (input.audience.countries || []).filter((c) => !dropOverlappingCountries(input.audience.countries || [], (input.audience.locations || []).filter((l) => !l.exclude)).includes(c)),
  };
}
