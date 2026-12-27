/**
 * What Google and link previews see. app/layout.tsx closes every page for Google; only pages that use pageMeta are open.
 * A client with an own domain gets their own name and address.
 */
import type { Metadata } from "next";
import { headers } from "next/headers";
import { hostFromHeaders, resolveBrand } from "@/lib/whitelabel";

export const brandHere = async () => resolveBrand(hostFromHeaders(await headers()), null);
/** The one real address of this website. Not APP_URL: that is the marketing site. */
export async function siteHere() {
  const brand = await brandHere();
  return brand.isWhiteLabel && brand.domain ? `https://${brand.domain}` : (process.env.NEXTAUTH_URL || "https://app.allchat.in").replace(/\/+$/, "");
}

/** `own`: the page speaks about AllChat, so it stays closed for Google on the domain of a client. */
export async function pageMeta(path: string, { title, description, own = false }: { title?: string; description?: string; own?: boolean } = {}): Promise<Metadata> {
  const brand = await brandHere(), site = await siteHere(), url = path === "/" ? site : site + path;
  const full = title ? `${title} | ${brand.appTitle}` : brand.isWhiteLabel ? brand.appTitle : "All Chat CRM - WhatsApp Automation";
  const about = description || (brand.isWhiteLabel ? `${brand.name} — WhatsApp marketing and CRM` : "Automate WhatsApp Marketing with AI Powered CRM");
  const image = site + (brand.isWhiteLabel ? "/api/app-icon?size=512" : "/app-icons/allchat-512.png");
  return {
    title: { absolute: full }, description: about, alternates: { canonical: url }, robots: { index: !(own && brand.isWhiteLabel), follow: true },
    openGraph: { type: "website", siteName: brand.name, title: full, description: about, url, locale: "en_IN", images: [{ url: image, width: 512, height: 512, alt: brand.name }] },
    twitter: { card: "summary", title: full, description: about, images: [image] },
  };
}
