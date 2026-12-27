import LegalPage from "@/components/LegalPage";
import { LEGAL, TERMS_VERSION } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta("/privacy", { title: "Privacy Policy", description: "Which personal data AllChat keeps, why it is used, who sees it, and how you can have it deleted.", own: true });

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      version={TERMS_VERSION}
      intro={`This policy explains how ${LEGAL.companyName} handles personal data in ${LEGAL.brandName}, in line with the Digital Personal Data Protection Act 2023 and the IT Act 2000.`}
      sections={[
        { title: "Two kinds of data", body: [
          "Account data: information about you as a customer (name, business details, contact details, login and activity records, billing). We decide how this is used.",
          "Your contacts' data: phone numbers, names, messages and other data you upload or receive through WhatsApp. You decide how this is used and are responsible for having the right to process it. We process it only to provide the Service to you.",
        ]},
        { title: "What we collect", body: [[
          "Information you give us: account and business details, WhatsApp Business account details, contacts and message content.",
          "Activity records: logins, IP address, browser, configuration changes, consent confirmations, message delivery data.",
          "Payment and wallet records.",
        ]]},
        { title: "Why we use it", body: [[
          "To provide, secure and support the Service and to bill for it.",
          "To prevent fraud and abuse, and to investigate complaints.",
          "To meet legal obligations, including record keeping and lawful requests from authorities.",
        ]]},
        { title: "Facebook and Instagram data", body: [
          "If you connect Facebook or Instagram, we receive through Facebook Login only what you allow: your name and Facebook user ID, the Pages, Instagram professional accounts and ad accounts you choose, and access tokens to act for them.",
          [
            "We use it to publish and schedule your posts, show and answer your Messenger and Instagram messages and comments, show insights, create and manage your ad campaigns, show ad account billing, and copy Lead Ads submissions into your CRM.",
            "Access tokens are stored encrypted. Card numbers are never sent to us — payment methods are managed on Meta's own billing pages.",
            "We do not sell this data or use it for advertising, and we do not share it except as needed to run the Service.",
          ],
          "To remove it: disconnect in Social Media → Connected Accounts, remove AllChat under Facebook Settings → Business integrations, or ask Facebook to delete your data. We then delete the data we received from Meta, and you can check the status at /meta-data-deletion with the confirmation code Facebook shows you.",
        ]},
        { title: "Who we share it with", body: [[
          "Meta (WhatsApp), to send and receive messages.",
          "Service providers that host and run the Service (for example cloud hosting, database, email), under confidentiality obligations.",
          "Your reseller or partner, if you joined through one, for the accounts they manage.",
          "Authorities, when required by law.",
        ], "We do not sell personal data."]},
        { title: "Security and retention", body: [
          "We use encryption in transit, hashed passwords, optional two-factor authentication and access controls. Activity logs are kept for at least 180 days and up to one year; other data is kept while your account is active and as required by law afterwards.",
        ]},
        { title: "Your rights", body: [
          `You can ask to access, correct or delete your personal data, or withdraw consent, by writing to ${LEGAL.grievanceOfficer.email}. Your contacts should contact you (the business that messaged them) first; we will help you respond.`,
        ]},
        { title: "Contact", body: [
          `Grievance Officer: ${LEGAL.grievanceOfficer.name}, ${LEGAL.grievanceOfficer.email}. General questions: ${LEGAL.supportEmail}.`,
        ]},
      ]}
    />
  );
}
