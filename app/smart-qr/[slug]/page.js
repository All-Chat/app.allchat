import { SmartQRDetailPage } from "@/components/qr/pages";

export const metadata = { title: "Smart QR Reports | Allchat CRM" };

export default async function Page({ params }) {
  const { slug } = await params;
  return <SmartQRDetailPage slug={slug} />;
}
