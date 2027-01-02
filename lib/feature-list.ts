/** Every feature of AllChat in plain words, with its menu pages and limits, for the Features page of the admin and reseller panels. Safe for the browser. */
import { categories } from "@/components/navConfig";
import { currentLocks } from "@/lib/sidebar-access";
import { firstLimit, openLimit, type LimitResource } from "@/lib/limitResources";

export type Feature = { id: string; label: string; what: string; links: string[]; limits: LimitResource[] };
export const FEATURE_GROUPS: { label: string; features: Feature[] }[] = [
  { label: "Chats and messages", features: [
    { id: "chat", label: "Live Chat", what: "Answer customers, send files, buttons, locations and payment links", links: ["/chat"], limits: ["voiceNotes", "scheduledMessages", "paymentLinks", "chatShares", "chatButtons", "chatForwards", "chatSnoozes", "chatDownloads"] },
    { id: "aitext", label: "AI text improvements", what: "Corrects a message, or makes it friendlier or shorter", links: [], limits: ["aiTextFixes"] },
    { id: "chatset", label: "Chat settings", what: "The page for sharing chats, blue ticks, late tickets and offers", links: ["/chat-settings"], limits: [] },
    { id: "autoshare", label: "Share chats in the team", what: "New chats go to the next team member by themselves", links: [], limits: ["autoShare"] },
    { id: "phoneapp", label: "Phone app", what: "AllChat on the phone, with alerts when it is closed", links: ["/phone-app"], limits: ["phoneDevices"] },
    { id: "msgalerts", label: "New message alerts", what: "Sound and pop-up when a customer writes", links: [], limits: ["messageAlerts"] },
    { id: "away", label: "Away message", what: "Automatic answer while they are closed", links: ["/away"], limits: ["awayMessages"] },
    { id: "tickets", label: "Tickets", what: "Requests that stay open until they are solved", links: ["/tickets"], limits: ["tickets", "ticketAlerts"] },
    { id: "quotes", label: "Quotations", what: "Prices the customer accepts and pays in the chat", links: ["/quotations"], limits: ["quotations"] },
    { id: "calls", label: "WhatsApp calls", what: "Take calls in the browser", links: ["/calls"], limits: [] },
    { id: "callout", label: "Calling customers", what: "Meta charges these calls by the minute, so this is off at first", links: [], limits: ["outgoingCalls"] },
    { id: "ratings", label: "Chat ratings", what: "Customers give 1 to 5 stars", links: ["/ratings"], limits: ["chatRatings"] },
    { id: "templates", label: "Templates", what: "Messages approved by Meta, in 111 languages", links: ["/dashboard/templates", "/dashboard/view-templates"], limits: ["templates"] },
    { id: "carousel", label: "Carousel templates", what: "Templates with cards to swipe, with or without products", links: ["/dashboard/carousel-template"], limits: [] },
    { id: "library", label: "Template library", what: "Meta's ready-made templates", links: ["/dashboard/template-library"], limits: ["libraryTemplates"] },
    { id: "groups", label: "Template groups", what: "Templates put together, with their numbers", links: ["/dashboard/template-groups"], limits: ["templateGroups"] },
    { id: "flows", label: "Flows", what: "Screens with questions that open inside WhatsApp, for templates, and their answers", links: ["/dashboard/flows", "/dashboard/flows/responses"], limits: ["metaFlows"] },
    { id: "offers", label: "Limited-time offers", what: "Templates with a countdown and a code", links: ["/dashboard/offer-template"], limits: ["offerTemplates"] },
    { id: "test", label: "Test messages", what: "Send one template to one number", links: ["/send-message", "/test-messages"], limits: ["testMessages"] },
    { id: "widget", label: "Website chat button", what: "A WhatsApp button for their website", links: ["/web-widget"], limits: ["webWidgets"] },
    { id: "telegram", label: "Telegram", what: "Inbox and broadcasts with a Telegram bot", links: ["/telegram", "/telegram/broadcasts", "/telegram/broadcasts/reports", "/telegram/settings"], limits: ["telegramBroadcasts", "telegramReplies"] },
  ] },
  { label: "Campaigns", features: [
    { id: "campaigns", label: "Campaigns", what: "One template to many people, with reports and send again", links: ["/campaigns/create", "/campaigns/list", "/campaigns/reports"], limits: ["campaigns", "scheduledCampaigns"] },
    { id: "abtest", label: "Campaign test (A/B)", what: "Two versions, the better one goes to the rest", links: ["/campaigns/ab-test"], limits: ["abTests"] },
    { id: "repeat", label: "Repeating campaigns", what: "Sent again every day, week or month", links: ["/campaigns/repeat"], limits: ["repeatCampaigns"] },
    { id: "cap", label: "Offer limit per customer", what: "Nobody gets too many offers", links: [], limits: ["customerCap"] },
    { id: "drip", label: "Drip campaigns", what: "Several messages, one after another", links: ["/drip-campaigns/create", "/drip-campaigns", "/drip-campaigns/reports"], limits: ["dripCampaigns"] },
    { id: "sheets", label: "Google Sheets", what: "Campaigns from a Google Sheet", links: ["/dashboard/google-sheet-manager", "/dashboard/sheet-sync-list", "/dashboard/sheet-sync-campaign", "/dashboard/sheet-sync-campaign/list", "/dashboard/sheet-sync-reports"], limits: ["sheetSyncs", "sheetCampaigns"] },
    { id: "links", label: "Link shortener", what: "Short links that count clicks", links: ["/links"], limits: ["shortLinks"] },
    { id: "qr", label: "QR codes", what: "QR codes, also with spins and stamp cards", links: ["/qr-generator", "/smart-qr/create", "/smart-qr"], limits: ["smartQrs"] },
  ] },
  { label: "Automation", features: [
    { id: "workflows", label: "Workflows", what: "Automatic answers, with a test panel", links: ["/workflows"], limits: ["workflows", "workflowTests"] },
    { id: "ai", label: "AI Agent", what: "AI that answers customers", links: ["/agents"], limits: ["aiAgents", "aiSources", "aiReplies", "aiSocialReplies", "aiVoiceNotes"] },
    { id: "aitokens", label: "Buying AI tokens", what: "They turn their balance into AI tokens in Settings. Without tokens the AI does not answer", links: [], limits: ["aiTokenBuys"] },
    { id: "appointments", label: "Appointments", what: "Customers book a day and time", links: ["/appointments"], limits: ["appointments"] },
    { id: "apps", label: "Other apps", what: "Connect Zapier, calendars and more", links: ["/integrations"], limits: [] },
    { id: "restapi", label: "REST API use", what: "Keys and calls for their own software. It only shows after you allow it under Integrations", links: [], limits: ["apiCalls", "apiKeys"] },
  ] },
  { label: "Customers", features: [
    { id: "contacts", label: "Contacts", what: "All saved people, with import and merge", links: ["/contacts"], limits: ["contacts", "customFields"] },
    { id: "tags", label: "Tags", what: "Labels for contacts", links: ["/tags"], limits: ["tags"] },
    { id: "segments", label: "Segments", what: "Groups that update by themselves", links: ["/segments/create", "/segments"], limits: ["segments"] },
    { id: "optout", label: "Opted-out numbers", what: "Automatic STOP. The page can be switched off, STOP itself always counts", links: ["/opt-numbers"], limits: ["optNumbers"] },
    { id: "forms", label: "Forms", what: "Questions with saved answers", links: ["/forms", "/forms/responses"], limits: ["forms"] },
    { id: "waforms", label: "Forms inside WhatsApp", what: "The customer fills in everything at once", links: [], limits: ["whatsappForms"] },
    { id: "leads", label: "Lead pipeline", what: "Follow every lead from new to won", links: ["/lead-management", "/calendar"], limits: ["leadTypes", "leadAlerts"] },
    { id: "loyalty", label: "Loyalty points", what: "Points for paid orders", links: ["/loyalty"], limits: ["loyaltyMembers"] },
  ] },
  { label: "Selling", features: [
    { id: "shop", label: "Online shop", what: "Products, WhatsApp shop and orders", links: ["/ecommerce/products/list", "/ecommerce/categories/list", "/ecommerce/catalogues/list", "/ecommerce/templates", "/ecommerce/whatsapp", "/ecommerce/orders"], limits: ["products", "categories", "catalogues"] },
    { id: "stores", label: "Shopify and WooCommerce", what: "Order messages from their own store", links: ["/stores"], limits: ["storeConnections", "storeMessages"] },
  ] },
  { label: "Facebook and Instagram", features: [
    { id: "social", label: "Social media", what: "Posts, messages, comments, hashtags, influencers, events and sales tracking", links: ["/social/accounts", "/social/publish", "/social/calendar", "/social/inbox", "/social/comments", "/social/insights", "/social/hashtags", "/social/influencers", "/social/events", "/social/messenger", "/social/sales"], limits: ["socialAccounts", "socialPosts", "socialReplies", "commentWorkflows", "messengerOffers", "messengerUpdates"] },
    { id: "ads", label: "Meta ads", what: "Make and follow ads", links: ["/meta-ads", "/meta-ads/create", "/meta-ads/performance", "/meta-ads/results", "/meta-ads/billing"], limits: ["metaAdCampaigns"] },
    { id: "leadads", label: "Lead ads", what: "Leads from Facebook and Instagram forms", links: ["/lead-ads", "/lead-ads/forms", "/lead-ads/settings"], limits: ["leadWhatsApp"] },
  ] },
  { label: "Account", features: [
    { id: "numbers", label: "WhatsApp numbers", what: "How many numbers, and alerts about them", links: [], limits: ["whatsappNumbers", "whatsappAlerts"] },
    { id: "rights", label: "Rights per team member", what: "Forbid single things to a team member", links: [], limits: ["teamRights"] },
    { id: "daily", label: "Daily summary", what: "The day in one WhatsApp message for the owner", links: [], limits: ["dailySummaries"] },
    { id: "team", label: "Team pages", what: "Users, team inbox and team report", links: ["/tenant/users", "/tenant/inbox", "/tenant/report"], limits: [] },
    { id: "money", label: "Transactions", what: "What was paid and spent", links: ["/billing/history"], limits: [] },
  ] },
];

export type Limit = { max: number; period: string };
export type Access = { disabled: string[]; removed: string[]; limits: Record<string, Limit> };

/** "category:Sheets" stands for all pages of a section. Written out, so one of them can be switched on alone. */
export const writtenOut = (list: string[]) => [...new Set(currentLocks(list).flatMap((k) => (k.startsWith("category:") ? categories.find((c) => c.title === k.slice(9))?.items.map((i) => i.href) || [] : [k])))];
const none = (l?: Limit) => !!l && l.period !== "unlimited" && l.max === 0;

export function featureState(f: Feature, a: Access): "on" | "part" | "off" {
  const off = new Set([...writtenOut(a.disabled), ...writtenOut(a.removed)]);
  const parts = [...f.links.map((l) => off.has(l)), ...(f.links.length ? [] : f.limits.map((k) => none(a.limits[k] || firstLimit(k))))];
  if (f.links.length && f.limits.length && f.limits.every((k) => none(a.limits[k] || firstLimit(k)))) return "off";
  return parts.length && parts.every(Boolean) ? "off" : parts.some(Boolean) ? "part" : "on";
}

/** Off: the pages are locked and the limits are 0. On: both open again, as far as `most` allows (a reseller's own limit). */
export function switchFeature(f: Feature, a: Access, on: boolean, most: (key: string) => Limit | null): Access {
  const limits = { ...a.limits };
  for (const k of f.limits) {
    if (!on) limits[k] = { max: 0, period: "total" };
    else if (none(limits[k] || firstLimit(k))) limits[k] = most(k) || openLimit();
  }
  const rest = (list: string[]) => writtenOut(list).filter((l) => !f.links.includes(l));
  return { limits, removed: rest(a.removed), disabled: on ? rest(a.disabled) : [...rest(a.disabled), ...f.links] };
}
