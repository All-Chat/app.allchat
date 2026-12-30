import type { Metadata } from "next";
import OnboardingForm from "@/components/OnboardingForm";

export const metadata: Metadata = { title: "WhatsApp onboarding", robots: { index: false, follow: false } };

export default function Page() {
  return <OnboardingForm />;
}
