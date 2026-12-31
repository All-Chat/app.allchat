
import mongoose from "mongoose";
import { LIMIT_RESOURCES, firstLimit } from "../lib/limitResources";
import { dropOldModel } from "../lib/fresh-model";

/* =========================================================
   LIMIT SCHEMA
========================================================= */

const limitItemSchema = new mongoose.Schema(
  {
    max: { type: Number, default: -1 },
    period: {
      type: String,
      enum: ["day", "month", "year", "total", "unlimited"],
      default: "unlimited",
    },
  },
  { _id: false }
);

/* =========================================================
   USAGE SCHEMA
========================================================= */

const usageItemSchema = new mongoose.Schema(
  {
    count: { type: Number, default: 0 },
    resetAt: { type: Date, default: null },
  },
  { _id: false }
);

const limitsShape = Object.fromEntries(
  LIMIT_RESOURCES.map((key) => [key, { type: limitItemSchema, default: () => firstLimit(key) }])
);

const usageShape = Object.fromEntries(
  LIMIT_RESOURCES.map((key) => [key, { type: usageItemSchema, default: () => ({ count: 0, resetAt: null }) }])
);

/* =========================================================
   WHATSAPP NUMBER SCHEMA
========================================================= */

const whatsappNumberSchema = new mongoose.Schema(
  {
    name: { type: String, default: "Default Number" },
    wabaId: { type: String, default: null },
    whatsappPhoneNumberId: { type: String, default: null },
    whatsappAccessToken: { type: String, default: null },
    displayPhoneNumber: { type: String, default: null },
    verifiedName: { type: String, default: null },
    phoneStatus: { type: String, default: "UNKNOWN" },
    isActive: { type: Boolean, default: false },
    source: { type: String, default: "manual" },
    /** Set on a copy given by the main account: its user id (lib/shared-numbers.ts) */
    sharedFrom: { type: String, default: null },
    addedAt: { type: Date, default: Date.now },
    businessId: { type: String, default: null },

    setupStatus: {
      type: String,
      enum: [
        "PROCESSING",
        "WAITING_CREDIT_LINE",
        "CREDIT_LINE_READY",
        "SUBSCRIBING",
        "REGISTERING",
        "READY",
        "FAILED",
      ],
      default: "PROCESSING",
    },

    creditLineStatus: {
      type: String,
      enum: [
        "PENDING",
        "PROCESSING",
        "READY",
        "FAILED",
        "CONNECTED",
      ],
      default: "PENDING",
    },

    creditLineId: { type: String, default: null },
    creditLineError: { type: String, default: null },

    subscriptionStatus: {
      type: String,
      enum: [
        "PENDING",
        "SUBSCRIBING",
        "SUBSCRIBED",
        "FAILED",
        "CONNECTED",
      ],
      default: "PENDING",
    },

    subscriptionError: { type: String, default: null },

    registrationStatus: {
      type: String,
      enum: [
        "PENDING",
        "REGISTERING",
        "REGISTERED",
        "FAILED",
        "PROCESSING",
      ],
      default: "PENDING",
    },

    registrationError: { type: String, default: null },
    registrationPin: { type: String, default: null },

    pinbotEmbeddedDetailStatus: {
      type: String,
      enum: ["PENDING", "PROCESSING", "SUCCESS", "FAILED"],
      default: "PENDING",
    },

    pinbotEmbeddedDetailResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    pinbotEmbeddedDetailError: { type: String, default: null },
    pinbotEmbeddedDetailAt: { type: Date, default: null },
    setupError: { type: String, default: null },
    setupStartedAt: { type: Date, default: null },
    nextSetupAttemptAt: { type: Date, default: null },
    setupCompletedAt: { type: Date, default: null },
    /** Set up without the admin (autoSetup in lib/number-setup.ts): on, tries so far, and who works on it until when */
    autoSetup: { type: Boolean, default: false },
    setupTries: { type: Number, default: 0 },
    setupLease: { type: Date, default: null },
    /** Also in the WhatsApp Business app (lib/phone-app.ts): when contacts and old chats were asked for, when to try next, and since when the app is disconnected */
    onPhoneApp: { type: Boolean, default: false },
    syncContactsAt: { type: Date, default: null },
    syncHistoryAt: { type: Date, default: null },
    syncNextAt: { type: Date, default: null },
    syncError: { type: String, default: null },
    phoneAppOffAt: { type: Date, default: null },
  },
  { _id: true, timestamps: true }
);

/* =========================================================
   USER SCHEMA
========================================================= */

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    password: { type: String, required: true },

    isTenant: { type: Boolean, default: false },
    tenantId: { type: String, default: null, index: true },
    parentTenantId: { type: String, default: null, index: true },
    /** The user who added this one (lib/team-levels.ts); null = directly under the main account */
    managerId: { type: String, default: null, index: true },
    /** Everyone above this user in the tree, the highest first and managerId last; without the main account */
    managerPath: { type: [String], default: [], index: true },
    /** Main account, set in the admin panel: levels of users below it (0 = no limit), and users below its sub-users (-1 = no limit) */
    maxUserLevels: { type: Number, default: 0 },
    maxDeepUsers: { type: Number, default: -1 },
    /** Same WhatsApp number as the account above, or only an own one (lib/number-rule.ts); numberModeBy = "admin" (AllChat) or "reseller" when it was set in their panel, which the team can't change */
    numberMode: { type: String, enum: ["any", "shared", "own"], default: "any" },
    numberModeBy: { type: String, default: "" },
    /** How many users a sub-user may have in its whole branch; set by whoever is above it */
    userSlots: { type: Number, default: 0 },
    maxSubUsers: { type: Number, default: 0 },

    /* Reseller (white label partner) — has its own Admin Panel for its customers */
    isReseller: { type: Boolean, default: false },
    maxResellerCustomers: { type: Number, default: 0 },
    /** _id of the reseller that created this customer (null for AllChat's own users) */
    resellerId: { type: String, default: null, index: true },

    /* Legal acceptance records (version, when, from where) */
    termsAccepted: {
      version: { type: String, default: null },
      at: { type: Date, default: null },
      ip: { type: String, default: "" },
      userAgent: { type: String, default: "" },
    },
    resellerTermsAccepted: {
      version: { type: String, default: null },
      at: { type: Date, default: null },
      ip: { type: String, default: "" },
      userAgent: { type: String, default: "" },
    },

    /** Confirmed email address of this login: codes for a new password go there (app/api/password-reset) */
    loginEmail: { type: String, default: undefined, index: true },
    /** Signed up alone on /signup (lib/signup.ts): the Google account is the proof, and sets a new password later */
    signup: {
      googleId: { type: String, default: undefined, index: true },
      email: { type: String, default: undefined },
      at: { type: Date, default: undefined },
    },

    /* Business details (know your customer) */
    kyc: {
      businessName: { type: String, default: "" },
      gstin: { type: String, default: "" },
      contactName: { type: String, default: "" },
      contactPhone: { type: String, default: "" },
      contactEmail: { type: String, default: "" },
      address: { type: String, default: "" },
      verified: { type: Boolean, default: false },
      verifiedAt: { type: Date, default: null },
      verifiedBy: { type: String, default: "" },
      notes: { type: String, default: "" },
    },

    /* Two-factor authentication (TOTP). Secrets are encrypted; recovery codes are hashed. */
    twoFactor: {
      enabled: { type: Boolean, default: false },
      secret: { type: String, default: null },
      pendingSecret: { type: String, default: null },
      recoveryCodes: { type: [String], default: [] },
      enabledAt: { type: Date, default: null },
    },

    /* WhatsApp details */
    wabaId: { type: String, default: null },
    whatsappPhoneNumberId: { type: String, default: null },
    whatsappAccessToken: { type: String, default: null },
    whatsappNumbers: {
      type: [whatsappNumberSchema],
      default: [],
    },

    /* =====================================================
       META PRODUCT CATALOGUE DETAILS
    ===================================================== */

    metaCatalogId: {
      type: String,
      default: null,
      index: true,
    },

    metaCatalogName: {
      type: String,
      default: null,
    },

    metaCatalogBusinessId: {
      type: String,
      default: null,
    },

    /* Balance and message pricing */
    balance: { type: Number, default: 0 },
    totalRecharged: { type: Number, default: 0 },
    /** Campaigns need the full price in the balance first (lib/prepaid.ts). AllChat admin only; on for own signups */
    prepaid: { type: Boolean, default: false },
    pricePerMessage: { type: Number, default: 0.9 },
    priceMarketing: { type: Number, default: 0.9 },
    priceUtility: { type: Number, default: 0.5 },
    priceAuthentication: { type: Number, default: 0.3 },

    /* Outgoing Message Billing Settings */
    outgoingMessageBillingEnabled: {
      type: Boolean,
      default: false,
    },

    pricePerOutgoingMessage: {
      type: Number,
      default: 0.5,
    },

    /* Free Message Quota */
    freeOutgoingMessages: {
      type: Number,
      default: 0,
    },

    outgoingMessagesSent: {
      type: Number,
      default: 0,
    },


    /** true: every country, also India, costs what the price list says. false: India costs the prices above, as agreed before */
    usesPriceList: { type: Boolean, default: false },
    /** More than 0: only the countries below can be messaged */
    maxEnabledCountries: { type: Number, default: 0 },
    /** Special prices of this account; they count before the price list */

    enabledCountries: [
      {
        name: { type: String, default: "" },
        code: { type: String, default: "" },
        priceMarketing: { type: Number, default: 0.9 },
        priceUtility: { type: Number, default: 0.5 },
        priceAuthentication: { type: Number, default: 0.3 },
      },
    ],

    /* Account status and plan */
    accountStatus: {
      type: String,
      enum: ["active", "expired", "suspended"],
      default: "active",
    },

    planExpiry: { type: Date, default: null },
    planDuration: { type: String, default: null },
    /** With auto-pay the account works until then, also when the bank pays late (lib/plan-over.ts) */
    graceUntil: { type: Date, default: null },
    /** Signed up, but the free trial starts only when auto-pay is set up */
    trialWaiting: { type: Boolean, default: false },
    /** "basic", "growth", "pro" (lib/plan-features.ts), or "" when the admin only set a date */
    planId: { type: String, default: "" },
    /** The shortest plan they may buy, in months: 3, 6 or 12; 0 = the rule for everyone (Admin Panel → Plans) */
    minPlanMonths: { type: Number, default: 0 },
    /** Buying and renewing plans in their Settings; "" = decided by lib/plans.ts. AllChat admin only */
    planAccess: { type: String, enum: ["", "show", "disable", "hide"], default: "" },
    planActivatedAt: { type: Date, default: null },
    suspendedAt: { type: Date, default: null },
    /** When the password was last changed and by whom. The password itself is only kept as a hash. */
    passwordChange: { at: { type: Date, default: null }, by: { type: String, default: "" } },
    /** Hash of the optional password for the reseller panel / Users page (lib/panel-password.ts); never read by default */
    panelPassword: { type: String, default: null, select: false },
    /** Logins from before this time are refused: the admin logged the user out (lib/session-end.ts) */
    sessionsEndedAt: { type: Date, default: null },
    suspendedReason: { type: String, default: null },

    /* White Label Settings */
    whiteLabel: {
      enabled: { type: Boolean, default: false },
      appName: { type: String, default: "" },
      logoUrl: { type: String, default: "" },
      primaryColor: { type: String, default: "#10b981" },
      supportEmail: { type: String, default: "" },
      /** Custom domain without protocol, e.g. app.therealleads.in */
      brandUrl: { type: String, default: "", index: true },
      faviconUrl: { type: String, default: "" },
      loginTagline: { type: String, default: "" },
      hideChatbot: { type: Boolean, default: false },
      /** SSL setup for brandUrl: none | pending | active | failed */
      sslStatus: { type: String, default: "none" },
      sslMessage: { type: String, default: "" },
      sslUpdatedAt: { type: Date, default: null },
      /** The client's own Meta app (optional, lib/meta-app.ts). Secret is encrypted. */
      meta: {
        appId: { type: String, default: "" },
        appSecretEnc: { type: String, default: "" },
        configId: { type: String, default: "" },
        /** Login configuration for Facebook, Instagram, Ads and Leads (optional) */
        socialConfigId: { type: String, default: "" },
      },
      /** The client's own Google Cloud app for Google Sheets (optional). Secret is encrypted. */
      google: {
        clientId: { type: String, default: "" },
        clientSecretEnc: { type: String, default: "" },
      },
    },

    /* Google Sheets Integration */
    googleSheetId: { type: String, default: null },

    googleTokens: {
      access_token: { type: String, default: null },
      refresh_token: { type: String, default: null },
      scope: { type: String, default: null },
      expiry_date: { type: Number, default: null },
      /** Whose Google app issued these tokens (white label owner id), null = AllChat's */
      appOwnerId: { type: String, default: null },
    },

    /* "Add balance" in their Settings: show, disable or hide; "" = decided by lib/recharge.ts. Set by the AllChat admin only */
    rechargeAccess: { type: String, enum: ["", "show", "disable", "hide"], default: "" },
    /** The least they may add at once, in rupees: 0 = the usual amount, 1 = any amount. AllChat admin only (lib/recharge.ts) */
    minRecharge: { type: Number, default: 0 },
    /** Who the bills of "Add balance" are for, as typed last time */
    billTo: {
      name: { type: String, default: "" },
      gstin: { type: String, default: "" },
      state: { type: String, default: "" },
      address: { type: String, default: "" },
    },
    /** New lead alerts of the lead pipelines (lib/lead-alerts.ts); false = switched off by the admin or reseller */
    leadAlerts: { type: Boolean, default: true },
    /** Razorpay orders already added to the balance, so none is added twice */
    rechargeOrders: { type: [String], default: undefined, select: false },

    /** AI tokens left and used (lib/ai-tokens.ts). told: the last alert about them ("", "low" or "empty") */
    aiTokens: {
      input: { type: Number, default: 0 },
      output: { type: Number, default: 0 },
      usedInput: { type: Number, default: 0 },
      usedOutput: { type: Number, default: 0 },
      /** Had the free tokens of the first days; they are taken back in lib/ai-tokens.ts */
      free: { type: Boolean, default: false },
      told: { type: String, default: "" },
    },

    /* Alerts (lib/alerts.ts). lowState: what was told last about the balance ("", "low" or "empty") */
    alerts: {
      low: { type: Boolean, default: true },
      lowAmount: { type: Number, default: 100 },
      health: { type: Boolean, default: true },
      plan: { type: Boolean, default: true },
      phone: { type: String, default: "" },
      /** false: nothing goes to `phone`, the number stays saved */
      whatsapp: { type: Boolean, default: true },
      /** A customer writes: sound and pop-up on the website, and alerts on phones and computers (lib/push.ts) */
      replySite: { type: Boolean, default: true },
      replyApp: { type: Boolean, default: true },
      /** Which of their own WhatsApp numbers sends the alerts; "" = the first one */
      from: { type: String, default: "" },
      lowState: { type: String, default: "" },
    },

    hideIntegrations: { type: Boolean, default: false },
    /** Integration apps the admin blocked for this account (lib/integration-apps). */
    disabledIntegrations: { type: [String], default: [] },
    /** The AllChat REST API is hidden, and its keys do not work, until the admin switches it on */
    restApi: { type: Boolean, default: false },
    // Sidebar links the admin turned off. "Disabled" stays visible but greyed out and locked;
    // "removed" (Hide in the admin panel) disappears from the sidebar completely. Both block the page.
    hiddenSidebarLinks: { type: [String], default: [] },
    removedSidebarLinks: { type: [String], default: [] },
    // Set by the user's tenant for its own sub-users (combined with the admin's lists, see lib/sidebar-access)
    tenantHiddenSidebarLinks: { type: [String], default: [] },
    tenantRemovedSidebarLinks: { type: [String], default: [] },

    /* =====================================================
       HIDDEN REPORT ACTIONS
    ===================================================== */

    hiddenReportActions: {
      type: [String],
      default: [],
    },

    /** What the main account forbids this team member (lib/rights-list.ts) */
    noRights: { type: [String], default: [] },

    /* Limits + usage: one entry per resource in lib/limitResources.ts */
    limits: limitsShape,
    usage: usageShape,
  },
  { timestamps: true }
);

dropOldModel("User", UserSchema);

const User =
  mongoose.models.User ||
  mongoose.model("User", UserSchema);

export default User;
