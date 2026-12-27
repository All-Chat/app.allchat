import type { MetadataRoute } from "next";
import { siteHere } from "@/lib/seo";

/** Nothing is blocked here on purpose: Google must open a private page to see its "noindex" (app/layout.tsx, next.config.ts). */
export default async function robots(): Promise<MetadataRoute.Robots> {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${await siteHere()}/sitemap.xml` };
}
