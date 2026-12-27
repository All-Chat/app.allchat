import LegalPage from "@/components/LegalPage";
import { LEGAL, TERMS_VERSION } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta("/acceptable-use", { title: "Acceptable Use Policy", description: "What you may not do with AllChat: spam, forbidden content and misuse of the platform.", own: true });

export default function AcceptableUsePage() {
  return (
    <LegalPage
      title="Acceptable Use Policy"
      version={TERMS_VERSION}
      intro={`This policy lists what you may not do with ${LEGAL.brandName}. Breaking it can lead to immediate suspension, loss of wallet balance used for violating messages, and reporting to Meta or the authorities.`}
      sections={[
        { title: "Consent and spam", body: [[
          "Message only people who gave you clear permission (opt-in) to contact them on WhatsApp, for the kind of messages you send.",
          "No bought, rented, scraped or shared contact lists.",
          "Always honour \"stop\" / opt-out requests and do not message opted-out numbers.",
          "No bulk unsolicited promotions, misleading offers or excessive frequency.",
        ]]},
        { title: "Forbidden content", body: [[
          "Fraud, phishing, scams, fake lotteries, impersonation of people, brands or government bodies.",
          "Illegal goods or services, drugs, weapons, gambling or betting where not licensed, adult or sexual content, content involving minors.",
          "Hate speech, harassment, threats, defamation or content that incites violence.",
          "Malware, harmful links, or content that infringes copyright or trademarks.",
          "Anything that violates WhatsApp's Business Messaging Policy or Commerce Policy.",
        ]]},
        { title: "Misuse of the platform", body: [[
          "Trying to break into accounts, bypass limits, probe or attack our systems, or access data you are not allowed to see.",
          "Sharing your login with people outside your organisation, or reselling access without a reseller agreement.",
          "Using the Service to send messages on behalf of someone you have not verified.",
        ]]},
        { title: "Reporting abuse", body: [
          `Report misuse to ${LEGAL.grievanceOfficer.email}. We investigate reports and may suspend accounts while we do.`,
        ]},
      ]}
    />
  );
}
