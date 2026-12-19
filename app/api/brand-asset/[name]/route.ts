import path from "path";
import { promises as fs } from "fs";
import { BRAND_ASSET_DIR, BRAND_ASSET_NAME, BRAND_ASSET_TYPES } from "@/lib/brand-assets";

/** GET /api/brand-asset/<name> — public: logos must show on the login page before sign-in. */
export async function GET(_req: Request, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params;
  if (!BRAND_ASSET_NAME.test(name)) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(path.join(BRAND_ASSET_DIR, name));
    const ext = name.split(".").pop() as string;
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": BRAND_ASSET_TYPES[ext],
        // Names are random and never reused, so browsers can keep them for a year
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        // Stops scripts inside an SVG from running if someone opens the file directly
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
