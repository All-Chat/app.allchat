import { SmartQRDetailPage } from "@/components/qr/pages";

export const metadata = { title: "Smart QR Reports | All Chat CRM" };

export default async function Page({ params }) {
  const { slug } = await params;
  return <SmartQRDetailPage slug={slug} />;
}
