import CounterScreen from "@/components/qr/CounterScreen";

export const metadata = { title: "Counter code | All Chat CRM" };

export default async function Page({ params }) {
  const { slug } = await params;
  return <CounterScreen slug={slug} />;
}
