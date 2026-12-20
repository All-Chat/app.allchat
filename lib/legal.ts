/**
 * Legal settings shown in the Terms, Acceptable Use, Privacy and Reseller pages.
 * When you change a document's text, bump its version: everyone is asked to accept
 * again, and each acceptance is saved with the date, IP and browser.
 */
export const LEGAL = {
  /** The business that runs the platform */
  companyName: "AllChat",
  brandName: "AllChat",
  /** Where disputes are handled */
  jurisdiction: "India",
  supportEmail: "hello@allchat.in",
  /** Contact for complaints (India's IT Rules 2021 require a grievance contact) */
  grievanceOfficer: { name: "AllChat Grievance Officer", email: "hello@allchat.in" },
  lastUpdated: "20 December 2026",
};

/** Bump to ask every user to accept the Terms, Acceptable Use and Privacy again. */
export const TERMS_VERSION = "2026-12-20";
/** Bump to ask every reseller to accept the Reseller Agreement again. */
export const RESELLER_TERMS_VERSION = "2026-12-20";
