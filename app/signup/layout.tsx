import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ownSite } from "@/lib/signup";

/** Signing up is only for AllChat's own website: on the website of a reseller this address opens the login page. */
export default async function SignupLayout({ children }: { children: React.ReactNode }) {
  if (!(await ownSite(await headers()))) redirect("/");
  return children;
}
