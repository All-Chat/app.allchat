import DownloadPage from "@/components/phone/DownloadPage";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta("/download", { title: "Get the app", description: "Put your WhatsApp chats and customers on your phone or computer as an app, with alerts for new messages." });

export default function Page() {
  return <DownloadPage />;
}
