import { SmartQREditPage } from "@/components/qr/pages";

export const metadata = { title: "Edit Smart QR | All Chat CRM" };

export default async function Page({ params }) {
  const { slug } = await params;
  return <SmartQREditPage slug={slug} />;
}
