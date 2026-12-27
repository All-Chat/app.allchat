import LegalPage from "@/components/LegalPage";
import { LEGAL, TERMS_VERSION } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta("/terms", { title: "Terms of Service", description: "The rules for using AllChat: your account, your responsibilities, payments and WhatsApp policies.", own: true });

export default function TermsPage() {
  const co = LEGAL.companyName;
  return (
    <LegalPage
      title="Terms of Service"
      version={TERMS_VERSION}
      intro={`These Terms govern your use of the ${LEGAL.brandName} platform ("Service"), operated by ${co} ("we", "us"). This includes access through a partner's or reseller's own brand or domain. By creating an account, logging in or using the Service, you ("you", "the Customer") agree to these Terms, the Acceptable Use Policy and the Privacy Policy.`}
      sections={[
        { title: "The Service", body: [
          "The Service is a software tool to send and manage WhatsApp Business messages, campaigns, automations, contacts and related features. We provide the software only. You decide who you message, what you send and when.",
          "WhatsApp is a service of Meta Platforms. Your use of WhatsApp through the Service is also subject to Meta's WhatsApp Business Terms, Commerce Policy and Business Messaging Policy. Meta may limit, restrict or ban numbers or accounts at its own discretion.",
        ]},
        { title: "Your account", body: [
          "You must give true and complete information, including your business name and contact details, and keep it up to date. We or your reseller may ask for proof of identity or business registration at any time.",
          "You are responsible for everything done through your account and its sub-users, and for keeping passwords and two-factor codes secret. Tell us immediately if you suspect unauthorised access.",
        ]},
        { title: "Your responsibilities", body: [
          "You are solely responsible for:",
          [
            "your contact lists and having a lawful basis and the required consent (opt-in) for every person you message;",
            "the content of your messages, templates, media and automated replies;",
            "complying with all laws that apply to you, including the Information Technology Act 2000, the Digital Personal Data Protection Act 2023, consumer protection, telecom (TRAI) and advertising rules, and the laws of every country you message;",
            "honouring opt-out requests promptly;",
            "any complaints, claims, penalties or losses that result from your use of the Service.",
          ],
          "We do not review your messages before they are sent and are not responsible for them.",
        ]},
        { title: "Wallet, prices and payment", body: [
          "Messages are charged from a prepaid wallet at the prices shown for your account (which may differ by country and message type). Prices may change with notice. Wallet balances are non-refundable except where the law requires otherwise. Charges by Meta or telecom providers may apply separately.",
        ]},
        { title: "Suspension and termination", body: [
          "We (or your reseller) may suspend or close your account, block messages or remove content without prior notice if we reasonably believe you broke these Terms, the Acceptable Use Policy, Meta's policies or the law, if we receive complaints, or to protect the Service or others. You may stop using the Service at any time.",
        ]},
        { title: "Records and cooperation with authorities", body: [
          "We keep logs of account activity (such as logins, configuration changes, consent confirmations and message records) for security, billing and legal purposes, for at least the period required by law. We may share information with law enforcement or regulators when legally required, and with Meta when needed to operate WhatsApp services.",
        ]},
        { title: "Indemnity", body: [
          `You agree to defend, indemnify and hold harmless ${co}, its directors, employees and partners from any claims, damages, penalties, losses and costs (including reasonable legal fees) arising from your messages, your contacts, your breach of these Terms or of any law, or the actions of your sub-users.`,
        ]},
        { title: "Disclaimers and limitation of liability", body: [
          "The Service is provided \"as is\" and \"as available\". We do not guarantee uninterrupted service, message delivery or any business result. To the maximum extent permitted by law, we are not liable for indirect, incidental or consequential losses, or lost profits, and our total liability is limited to the amount you paid us in the 3 months before the claim.",
        ]},
        { title: "Intermediary status", body: [
          `${co} acts as an intermediary under the Information Technology Act 2000 and the IT (Intermediary Guidelines and Digital Media Ethics Code) Rules 2021 for content sent by users. Complaints can be sent to our Grievance Officer: ${LEGAL.grievanceOfficer.name}, ${LEGAL.grievanceOfficer.email}. We acknowledge complaints within 24 hours and aim to resolve them within 15 days.`,
        ]},
        { title: "Changes, law and disputes", body: [
          "We may update these Terms. When we do, we will ask you to accept the new version before you continue using the Service.",
          `These Terms are governed by the laws of ${LEGAL.jurisdiction}, and disputes are subject to the jurisdiction of the courts in ${LEGAL.jurisdiction}.`,
          `Questions: ${LEGAL.supportEmail}.`,
        ]},
      ]}
    />
  );
}
