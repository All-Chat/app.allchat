/**
 * The legal confirmations users must tick before creating a template or sending to many
 * people. Shared by the screens and the server, so the saved proof matches exactly what
 * the user saw. Change the wording -> bump CONSENT_VERSION.
 */
export const CONSENT_VERSION = "v1";

export type ConsentKind = "bulk" | "template";

export const CONSENT_TEXTS: Record<ConsentKind, string[]> = {
  bulk: [
    "Every contact in this list gave me clear permission (opt-in) to receive WhatsApp messages from my business. I did not buy, rent, scrape or copy this list from anyone.",
    "This campaign follows the law (IT Act 2000, DPDP Act 2023, TRAI and consumer rules) and WhatsApp's Business Messaging and Commerce Policies. It has no spam, fraud, misleading or illegal content.",
    "I will stop messaging anyone who opts out. I alone am responsible for this campaign, my contacts and any complaint, claim or penalty it causes.",
  ],
  template: [
    "This template is my own business's content. It is not misleading, fraudulent, hateful, adult or illegal, and does not impersonate any person, brand or authority.",
    "I have the right to use every name, logo, image and link in it, and it follows WhatsApp's Business Messaging and Commerce Policies.",
    "I alone am responsible for this template and every message sent with it.",
  ],
};

/** The value a screen sends once every box is ticked. */
export const consentToken = (kind: ConsentKind) => `${kind}-${CONSENT_VERSION}`;
