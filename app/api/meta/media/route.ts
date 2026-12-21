import { metaRoute, MetaError } from "@/lib/meta-social";
import { saveSocialMedia } from "@/lib/social-media-store";

export const runtime = "nodejs";

/** Upload a photo or video for a post, story, reel or ad. Returns a public URL Meta can fetch. */
export const POST = metaRoute(async (_actor, req: Request) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") throw new MetaError("No file uploaded");
  try {
    const saved = await saveSocialMedia(file.name, Buffer.from(await file.arrayBuffer()));
    return Response.json({ success: true, ...saved });
  } catch (e: unknown) {
    throw new MetaError(e instanceof Error ? e.message : "Upload failed");
  }
});
