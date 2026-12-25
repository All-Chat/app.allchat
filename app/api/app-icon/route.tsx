import { ImageResponse } from "next/og";
import { DEFAULT_BRAND, HEX_COLOR } from "@/lib/brand";
import { connectDB } from "@/lib/mongodb";
import { hostFromHeaders, resolveBrand } from "@/lib/whitelabel";

/** ?size=180|192|512: the app icon. AllChat has its logo, a white label brand its first letter on its colour. */
export async function GET(req: Request) {
  const asked = Number(new URL(req.url).searchParams.get("size")), size = [180, 192, 512].includes(asked) ? asked : 192;
  const brand = await connectDB().then(() => resolveBrand(hostFromHeaders(req.headers), null)).catch(() => DEFAULT_BRAND);
  if (!brand.isWhiteLabel) return new Response(null, { status: 302, headers: { Location: size === 180 ? "/app-icons/allchat-apple-180.png" : `/app-icons/allchat-${size}.png`, "Cache-Control": "public, max-age=3600" } });
  const color = HEX_COLOR.test(brand.primaryColor) ? brand.primaryColor : "#059669";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: color }}>
      <div style={{ width: size * 0.56, height: size * 0.5, display: "flex", alignItems: "center", justifyContent: "center", background: "#fff", borderRadius: size * 0.14, borderBottomLeftRadius: 0, color, fontSize: size * 0.34, fontWeight: 700 }}>{(brand.name.trim()[0] || "A").toUpperCase()}</div>
    </div>,
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
