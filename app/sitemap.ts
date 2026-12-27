import type { MetadataRoute } from "next";
import { TERMS_VERSION } from "@/lib/legal";
import { brandHere, siteHere } from "@/lib/seo";

/** Only the pages everybody may open. All others need a sign-in. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await siteHere(), pages = [{ url: site }, { url: `${site}/download` }];
  if ((await brandHere()).isWhiteLabel) return pages;
  return [...pages, { url: `${site}/signup` }, ...["privacy", "terms", "acceptable-use"].map((p) => ({ url: `${site}/${p}`, lastModified: TERMS_VERSION }))];
}
