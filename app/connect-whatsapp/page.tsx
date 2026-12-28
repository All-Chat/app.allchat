import type { Metadata } from "next";
import ConnectWhatsApp from "@/components/ConnectWhatsApp";

// Opened only with a personal link, so search engines leave it out
export const metadata: Metadata = { title: "Connect WhatsApp", robots: { index: false, follow: false } };

export default function Page() {
  return <ConnectWhatsApp />;
}
