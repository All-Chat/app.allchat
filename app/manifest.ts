import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import { DEFAULT_BRAND } from "@/lib/brand";
import { hostFromHeaders, resolveBrand } from "@/lib/whitelabel";

/** Makes the site an app on phones; with the name and colour of the client on a white label domain. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const host = hostFromHeaders(await headers());
  const brand = await connectDB().then(() => resolveBrand(host, null)).catch(() => DEFAULT_BRAND);
  // A new picture needs a new file name, else phones keep the old one
  const icons = brand.isWhiteLabel
    ? [192, 512].flatMap((n) => (["any", "maskable"] as const).map((purpose) => ({ src: `/api/app-icon?size=${n}`, sizes: `${n}x${n}`, type: "image/png", purpose })))
    : [192, 512].flatMap((n) => [{ src: `/app-icons/allchat-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" as const }, { src: `/app-icons/allchat-round-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "maskable" as const }]);
  return {
    name: brand.isWhiteLabel ? brand.appTitle : brand.name, short_name: brand.name.slice(0, 12), description: `${brand.name}: WhatsApp chats, campaigns and customers`, id: "/", start_url: "/chat", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff", categories: ["business", "productivity"], icons,
  };
}
