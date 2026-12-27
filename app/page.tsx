import SignInPage from "@/components/SignInPage";
import { brandHere, pageMeta, siteHere } from "@/lib/seo";

export const generateMetadata = () => pageMeta("/");

export default async function Page() {
  // Google takes the name of the website from here
  const site = { "@context": "https://schema.org", "@type": "WebSite", name: (await brandHere()).name, url: `${await siteHere()}/` };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(site).replace(/</g, "\\u003c") }} />
      <SignInPage />
    </>
  );
}
