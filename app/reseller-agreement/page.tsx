import LegalPage from "@/components/LegalPage";
import { LEGAL, RESELLER_TERMS_VERSION } from "@/lib/legal";

export const metadata = { title: "Reseller Agreement" };

export default function ResellerAgreementPage() {
  const co = LEGAL.companyName;
  return (
    <LegalPage
      title="Reseller Agreement"
      version={RESELLER_TERMS_VERSION}
      intro={`This Agreement applies in addition to the Terms of Service when ${co} lets you ("Reseller") offer the ${LEGAL.brandName} platform to your own customers, including under your own brand and domain (white label).`}
      sections={[
        { title: "Your customers are your responsibility", body: [[
          "You must verify the identity and business of every customer before giving them access (for example business name, GST or ID, phone and email) and keep these records for at least 1 year after the account closes.",
          "You must make every customer agree to terms at least as strict as our Terms of Service and Acceptable Use Policy.",
          "You are responsible for your customers' and their sub-users' use of the Service as if it were your own.",
          "You must act quickly on complaints, and suspend customers who break the rules.",
        ]]},
        { title: "Prices and wallet", body: [
          "We charge you the prices set for your account. You may charge your customers any price at or above those prices. Recharging a customer's wallet uses your own wallet balance. Wallet balances are non-refundable except where the law requires otherwise.",
        ]},
        { title: "White label", body: [
          `You may use your own brand name, logo and domain. You must not suggest that your customers' messages are endorsed by ${co} or Meta, and you must use names and logos you have the right to use.`,
        ]},
        { title: "Cooperation and records", body: [
          "You must cooperate with us, Meta and authorities in any investigation, and give customer verification records on request. We may view activity of your account and your customers' accounts for security, billing and compliance.",
        ]},
        { title: "Indemnity", body: [
          `You agree to indemnify ${co} against all claims, penalties, losses and costs caused by you, your customers or their sub-users, including breaches of law or of Meta's policies.`,
        ]},
        { title: "Suspension and ending", body: [
          "We may suspend your reseller access or any of your customers immediately to stop abuse or comply with law. Either side may end this Agreement with 30 days' written notice; on ending, your customers may be moved to us or closed.",
        ]},
      ]}
    />
  );
}
