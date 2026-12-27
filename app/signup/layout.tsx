import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { pageMeta } from "@/lib/seo";
import { ownSite } from "@/lib/signup";

export const generateMetadata = () => pageMeta("/signup", { title: "Create your account", description: "Open your AllChat account: choose a plan, connect your WhatsApp number and answer customers from one place.", own: true });

/** Signing up is only for AllChat's own website: on the website of a reseller this address opens the login page. */
export default async function SignupLayout({ children }: { children: React.ReactNode }) {
  if (!(await ownSite(await headers()))) redirect("/");
  return children;
}
