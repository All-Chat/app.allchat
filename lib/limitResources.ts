/**
 * Single source of truth for every per-user usage limit.
 * Client-safe (no DB imports): used by the User model, lib/limits,
 * the admin API and the admin Limits tab.
 */

export const LIMIT_RESOURCE_DEFS = [
  // Messaging
  { key: "templates", label: "Templates", group: "Messaging", description: "Message template creation (incl. e-commerce templates)" },
  { key: "libraryTemplates", label: "Library Templates", group: "Messaging", description: "Templates added from Meta's library (they also count as templates)" },
  { key: "offerTemplates", label: "Limited-time Offers", group: "Messaging", description: "Offer templates with a countdown (they also count as templates)" },
  { key: "templateGroups", label: "Template Groups", group: "Messaging", description: "Groups of templates (use Total)" },
  { key: "testMessages", label: "Test Messages", group: "Messaging", description: "Test message sends" },
  { key: "whatsappNumbers", label: "WhatsApp Numbers", group: "Messaging", description: "Multiple WA numbers per user" },
  { key: "webWidgets", label: "Website Chat Widgets", group: "Messaging", description: "WhatsApp chat buttons for websites (Website Chat Widget)" },
  // Live Chat
  { key: "voiceNotes", label: "Voice Notes", group: "Live Chat", description: "Voice notes recorded and sent from Live Chat" },
  { key: "scheduledMessages", label: "Send Later Messages", group: "Live Chat", description: "Live Chat messages planned for a later time" },
  { key: "paymentLinks", label: "Payment Links", group: "Live Chat", description: "Razorpay payment links sent from Live Chat" },
  { key: "chatDownloads", label: "Chat Downloads", group: "Live Chat", description: "Chats downloaded as a text or Excel file" },
  { key: "chatShares", label: "Locations & Contact Cards", group: "Live Chat", description: "Locations and contact cards sent from Live Chat" },
  { key: "chatRatings", label: "Rating Requests", group: "Live Chat", description: "Messages that ask the customer to rate the chat" },
  { key: "whatsappAlerts", label: "WhatsApp Alerts", group: "Live Chat", description: "Low balance, number and template alerts sent to this account on WhatsApp" },
  // Telegram
  { key: "telegramBroadcasts", label: "Telegram Broadcasts", group: "Telegram", description: "Broadcasts sent to everyone who started the Telegram bot (drafts are free)" },
  { key: "telegramReplies", label: "Telegram Inbox Replies", group: "Telegram", description: "Replies sent from the Telegram Inbox to people who messaged the bot" },
  // Campaigns
  { key: "campaigns", label: "Campaigns", group: "Campaigns", description: "Campaign creation & launch" },
  { key: "scheduledCampaigns", label: "Planned Campaigns", group: "Campaigns", description: "Campaigns set to start by themselves at a later time" },
  { key: "dripCampaigns", label: "Drip Campaigns", group: "Campaigns", description: "Drip campaign creation" },
  // E-commerce
  { key: "products", label: "Products", group: "E-commerce", description: "Product creation" },
  { key: "categories", label: "Categories", group: "E-commerce", description: "Product category creation" },
  { key: "catalogues", label: "Catalogues", group: "E-commerce", description: "Catalogue creation" },
  { key: "storeConnections", label: "Online Stores", group: "E-commerce", description: "Shopify / WooCommerce stores connected at the same time (use Total)" },
  { key: "storeMessages", label: "Store WhatsApp Messages", group: "E-commerce", description: "Order, COD, shipping and cart messages sent to store customers (wallet is charged as well)" },
  // Automation
  { key: "workflows", label: "Workflows", group: "Automation", description: "Automation workflow creation" },
  { key: "workflowTests", label: "Workflow Tests", group: "Automation", description: "Tests opened in the workflow editor (nothing is sent)" },
  { key: "aiAgents", label: "AI Agents", group: "Automation", description: "AI Agent creation" },
  { key: "aiSources", label: "PDFs & Websites for AI", group: "Automation", description: "PDF files and websites an AI Agent reads to learn from" },
  { key: "aiReplies", label: "AI Replies on WhatsApp", group: "Automation", description: "Answers the AI Agent sends on WhatsApp. They also use AI tokens" },
  { key: "aiTokenBuys", label: "AI Token Purchases", group: "Automation", description: "Times they buy AI tokens with their balance (at least ₹500 each time)" },
  { key: "aiSocialReplies", label: "AI Replies on Instagram & Facebook", group: "Automation", description: "Answers the AI Agent sends on Instagram and Messenger. They also use AI tokens" },
  { key: "aiVoiceNotes", label: "Voice Notes Read by AI", group: "Automation", description: "Customer voice notes the AI Agent listens to. Listening counts 3 times in AI tokens" },
  { key: "tags", label: "Tags", group: "Automation", description: "Contact & group tag creation" },
  // REST API: only for the accounts the admin allowed it for
  { key: "apiCalls", label: "REST API Calls", group: "REST API", description: "Every call made with an API key" },
  { key: "apiKeys", label: "REST API Keys", group: "REST API", description: "Keys that work at the same time (use Total, 10 at most)" },
  // Segments
  { key: "segments", label: "Segments", group: "Segments", description: "Contact segment creation" },
  // Contacts
  { key: "contacts", label: "Contacts", group: "Contacts", description: "Contacts added by hand or imported on the Contacts page" },
  { key: "customFields", label: "Custom Fields", group: "Contacts", description: "Custom contact field creation" },
  { key: "optNumbers", label: "Opted-Out Numbers", group: "Contacts", description: "Opted-out contact numbers" },
  { key: "forms", label: "Forms", group: "Contacts", description: "Form creation" },
  { key: "loyaltyMembers", label: "Loyalty Customers", group: "Contacts", description: "Customers who collect loyalty points" },
  // QR Codes
  { key: "smartQrs", label: "Smart QR Codes", group: "QR Codes", description: "Smart QR code creation" },
  { key: "shortLinks", label: "Short Links", group: "Campaigns", description: "Short links made on the Link Shortener page" },
  // Sheets
  { key: "sheetSyncs", label: "Sheet Configurations", group: "Sheets", description: "Google Sheet sync configs" },
  { key: "sheetCampaigns", label: "Sheet Campaigns", group: "Sheets", description: "Sheet sync campaign creation" },
  // Leads & Appointments
  { key: "leadTypes", label: "Lead Types", group: "Leads", description: "Lead type / pipeline stage creation" },
  { key: "leadAlerts", label: "New Lead Alerts", group: "Leads", description: "Alerts when a new lead comes into a pipeline (leads that come together count as one)" },
  { key: "appointments", label: "Appointments", group: "Appointments", description: "Manually booked appointments" },
  // Social Media & Meta (counted on the account owner; team members share it)
  { key: "socialAccounts", label: "Connected Pages & Instagram", group: "Social & Meta Ads", description: "Facebook Pages + Instagram accounts that can be switched on at the same time (use Total)" },
  { key: "socialPosts", label: "Social Posts", group: "Social & Meta Ads", description: "Posts, reels and stories published or scheduled (drafts are free)" },
  { key: "socialReplies", label: "Inbox & Comment Replies", group: "Social & Meta Ads", description: "Messenger / Instagram DM replies and comment replies sent from AllChat" },
  { key: "commentWorkflows", label: "Instagram & Facebook Workflow Messages", group: "Social & Meta Ads", description: "Messages and comment answers sent by workflows, e.g. comment to message" },
  { key: "messengerOffers", label: "Messenger Offers", group: "Social & Meta Ads", description: "Offers sent to people who asked for them in Messenger. Meta charges the customer's own ad account" },
  { key: "messengerUpdates", label: "Messenger Updates", group: "Social & Meta Ads", description: "Order and appointment updates sent in Messenger with a template" },
  { key: "metaAdCampaigns", label: "Meta Ad Campaigns", group: "Social & Meta Ads", description: "Facebook & Instagram ad campaigns created from AllChat" },
  { key: "leadWhatsApp", label: "Lead Ads WhatsApp Messages", group: "Social & Meta Ads", description: "Automatic or manual WhatsApp messages sent to Lead Ads leads (wallet is charged as well)" },
  { key: "messageAlerts", label: "New Message Alerts", group: "Live Chat", description: "Sound and pop-up when a customer writes (0 = off, any other number = on)" },
  { key: "awayMessages", label: "Away Messages", group: "Live Chat", description: "Automatic answers sent while the business is closed" },
  { key: "tickets", label: "Tickets", group: "Live Chat", description: "Tickets made for customers" },
  { key: "quotations", label: "Quotations", group: "Live Chat", description: "Quotations sent in the chat" },
  { key: "outgoingCalls", label: "Calls to Customers", group: "Live Chat", description: "WhatsApp calls that your side starts. Meta charges these by the minute, so they are off until you allow them" },
  { key: "whatsappForms", label: "WhatsApp Forms", group: "Contacts", description: "Forms sent that open inside WhatsApp" },
  { key: "metaFlows", label: "WhatsApp Flows", group: "Contacts", description: "Flows made in AllChat, for templates" },
  { key: "abTests", label: "Campaign Tests (A/B)", group: "Campaigns", description: "Tests with two versions of a campaign" },
  { key: "autoShare", label: "Chats Shared by Themselves", group: "Live Chat", description: "New chats given to a team member by AllChat" },
  { key: "chatButtons", label: "Messages with Buttons", group: "Live Chat", description: "Messages with buttons, and asking for a location" },
  { key: "chatForwards", label: "Forwarded Messages", group: "Live Chat", description: "Messages sent on to other chats" },
  { key: "chatSnoozes", label: "Chats for Later", group: "Live Chat", description: "Chats that come back at a chosen time" },
  { key: "aiTextFixes", label: "AI Text Improvements", group: "Live Chat", description: "Messages corrected, made friendlier or shorter by AI. They also use AI tokens" },
  { key: "ticketAlerts", label: "Late Ticket Alerts", group: "Live Chat", description: "Alerts for tickets that are open too long" },
  { key: "phoneDevices", label: "Phones and Computers with Alerts", group: "Live Chat", description: "Devices that get alerts also when AllChat is closed" },
  { key: "dailySummaries", label: "Daily Summaries", group: "Live Chat", description: "The day in one message for the owner" },
  { key: "teamRights", label: "Rights per Team Member", group: "Live Chat", description: "Forbid single things to a team member (0 = off, any other number = on)" },
  { key: "repeatCampaigns", label: "Repeating Campaigns", group: "Campaigns", description: "Campaigns that are sent again every day, week or month" },
  { key: "customerCap", label: "Offer Limit per Customer", group: "Campaigns", description: "Not too many offers for one customer (0 = off, any other number = on)" },
] as const;

export type LimitResource = (typeof LIMIT_RESOURCE_DEFS)[number]["key"];

export const LIMIT_RESOURCES: LimitResource[] = LIMIT_RESOURCE_DEFS.map((d) => d.key);

export const LIMIT_PERIODS = ["day", "month", "year", "total", "unlimited"] as const;

export type LimitValue = { max: number; period: string };

/** Costs money at Meta, so an account has it only after the admin (or its reseller) sets a limit. */
const OFF_AT_FIRST: string[] = ["outgoingCalls"];
/** The limit of an account that nobody set one for. */
export const firstLimit = (key: string): LimitValue => (OFF_AT_FIRST.includes(key) ? { max: 0, period: "total" } : { max: -1, period: "unlimited" });

export function defaultLimits(): Record<LimitResource, LimitValue> {
  return Object.fromEntries(LIMIT_RESOURCES.map((k) => [k, firstLimit(k)])) as Record<
    LimitResource,
    LimitValue
  >;
}

export function defaultUsage(): Record<LimitResource, { count: number; resetAt: null }> {
  return Object.fromEntries(LIMIT_RESOURCES.map((k) => [k, { count: 0, resetAt: null }])) as Record<
    LimitResource,
    { count: number; resetAt: null }
  >;
}

/** What an account gets when a feature is switched on or is part of its plan. */
export const openLimit = (): LimitValue => ({ max: -1, period: "unlimited" });

/** Next reset date for periodic usage limits (null for total/unlimited). */
export function getNextResetDate(period: string): Date | null {
  const now = new Date();
  switch (period) {
    case "day": {
      const reset = new Date(now);
      reset.setHours(24, 0, 0, 0);
      return reset;
    }
    case "month": {
      const reset = new Date(now);
      reset.setMonth(reset.getMonth() + 1, 1);
      reset.setHours(0, 0, 0, 0);
      return reset;
    }
    case "year": {
      const reset = new Date(now);
      reset.setFullYear(reset.getFullYear() + 1, 0, 1);
      reset.setHours(0, 0, 0, 0);
      return reset;
    }
    default:
      return null;
  }
}
