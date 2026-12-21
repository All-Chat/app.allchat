import { promises as fs } from "fs";
import { isSocialName, mimeOf, socialMediaPath } from "@/lib/social-media-store";

export const runtime = "nodejs";

/** Public on purpose: Facebook and Instagram download post media from here. Names are random. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!isSocialName(name)) return new Response("Not found", { status: 404 });
  try {
    const buf = await fs.readFile(socialMediaPath(name));
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": mimeOf(name),
        "Content-Length": String(buf.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
