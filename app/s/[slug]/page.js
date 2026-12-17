import { notFound } from "next/navigation";
import SmartPage from "@/components/qr/SmartPage";
import { loadQR, publicView } from "@/lib/smartqr";

// Public Smart QR page (what customers see after scanning). No login needed.
async function getQR(slug) {
  try {
    const qr = await loadQR(slug);
    return qr ? JSON.parse(JSON.stringify(publicView(qr.toObject()))) : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const qr = await getQR(slug);
  if (!qr) return { title: "Not found", robots: { index: false } };
  return { title: qr.name, description: qr.tagline || `Follow ${qr.name}, leave a review and collect rewards.`, robots: { index: false, follow: false } };
}

export default async function Page({ params }) {
  const { slug } = await params;
  const qr = await getQR(slug);
  if (!qr) notFound();
  // Full screen, above the CRM header, chatbot and other app chrome.
  return (
    <div className="fixed inset-0 z-[400] overflow-y-auto">
      <SmartPage qr={qr} />
    </div>
  );
}
