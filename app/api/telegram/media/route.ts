import { tgRoute, TgError } from "@/lib/telegram";
import { saveTgMedia } from "@/lib/telegram-media";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Attach a photo, video, GIF or document to a Telegram broadcast (kept until it's sent). */
export const POST = tgRoute(
  async (_actor, req: Request) => {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") throw new TgError("No file uploaded");
    try {
      const saved = await saveTgMedia(file.name, Buffer.from(await file.arrayBuffer()));
      return Response.json({ success: true, ...saved });
    } catch (e: unknown) {
      throw new TgError(e instanceof Error ? e.message : "Upload failed");
    }
  },
  { pages: ["/telegram/broadcasts"] }
);
