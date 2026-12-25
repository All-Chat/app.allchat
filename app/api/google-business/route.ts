import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fail } from "@/lib/chat-scope";
import { signedCommerceMediaUrl } from "@/lib/commerce";
import { addPhoto, addPost, businessFail, BusinessError, categories, deletePhoto, deletePost, numbers, photos, places, posts, profile, reviews, saveProfile, searchWords, type At } from "@/lib/google-business";
import { keyPoints, postToGoogle } from "@/lib/google-business-logic";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { connectDB } from "@/lib/mongodb";
import type { SavedHome } from "@/lib/nearby";
import CommerceMedia from "@/models/CommerceMedia";
import GoogleBusiness from "@/models/GoogleBusiness";

export const maxDuration = 60;
const who = async () => (await getServerSession(authOptions))?.user?.id as string | undefined;

/** ?what=places | profile | posts | photos | overview | categories, with &login, &account and &place */
export async function GET(req: Request) {
  const userId = await who();
  if (!userId) return fail("Unauthorized", 401);
  const q = new URL(req.url).searchParams, what = q.get("what"), at: At = { userId, login: q.get("login") || "", account: q.get("account") || "", place: q.get("place") || "" };
  const send = (data: object) => Response.json({ success: true, ...data });
  try {
    if (what === "places") return send(await places(userId));
    if (what === "profile") return send({ profile: await profile(at) });
    if (what === "posts") return send({ posts: await posts(at) });
    if (what === "photos") return send({ photos: await photos(at) });
    if (what === "categories") return send({ categories: await categories(at, q.get("q") || "", q.get("region") || "") });
    if (what === "overview") {
      // One part Google does not give must not hide the others
      const missing: string[] = [];
      const get = <T,>(name: string, p: Promise<T>) => p.catch((e) => {
        if (e instanceof BusinessError && e.kind === "connect") throw e;
        missing.push(name);
        console.warn("[google business] overview:", name, (e as Error)?.message);
        return null;
      });
      const [p, r, ps, ph, n, words, saved] = await Promise.all([
        get("profile", profile(at)), get("reviews", reviews(at)), get("posts", posts(at)), get("photos", photos(at)), get("numbers", numbers(at)), get("search words", searchWords(at)),
        GoogleBusiness.findOne({ userId }).select("homes").lean<{ homes?: SavedHome[] }>(),
      ]);
      const { score, points } = keyPoints({ profile: p, reviews: r && { average: r.average, total: r.total, list: r.reviews }, posts: ps, photos: ph, comparison: p && saved?.homes?.find((h) => h.id === p.mapsId)?.last });
      return send({ profile: p, rating: r && { average: r.average, total: r.total }, numbers: n, words, score, points, missing });
    }
    return fail("Not found", 404);
  } catch (e) { return businessFail(e); }
}

/** A JPG or PNG that Google can fetch from AllChat. */
async function photoLink(userId: string, file: FormDataEntryValue | null): Promise<{ id: string; link: string } | string | null> {
  if (!(file instanceof File) || !file.size) return null;
  if (!["image/jpeg", "image/png"].includes(file.type)) return "Choose a JPG or PNG photo.";
  if (file.size > 5 * 1024 * 1024) return "This photo is too big. The most is 5 MB.";
  if (file.size < 10 * 1024) return "This photo is too small. Google wants at least 10 KB.";
  await connectDB();
  const saved = await CommerceMedia.create({ userId, fileName: file.name, mimeType: file.type, size: file.size, data: Buffer.from(await file.arrayBuffer()) });
  const id = String(saved._id), link = signedCommerceMediaUrl(id);
  if (link) return { id, link };
  await CommerceMedia.deleteOne({ _id: id });
  return "The address of this site is not set, so Google can't fetch the photo.";
}

/** JSON { do: "save", part, … } or { do: "deletePost" | "deletePhoto", id }; a form with do=post | photo, data and file */
export async function POST(req: Request) {
  const userId = await who();
  if (!userId) return fail("Unauthorized", 401);
  const isForm = (req.headers.get("content-type") || "").includes("multipart/form-data");
  let b: Record<string, unknown>, file: FormDataEntryValue | null = null;
  try {
    if (isForm) { const f = await req.formData(); b = JSON.parse(String(f.get("data") || "{}")); file = f.get("file"); } else b = await req.json();
  } catch { return fail("Something was wrong with the form. Please try again."); }
  const at: At = { userId, login: String(b.login || ""), account: String(b.account || ""), place: String(b.place || "") }, id = String(b.id || "");
  let media = "";
  try {
    if (b.do === "deletePost") { await deletePost(at, id); return Response.json({ success: true }); }
    if (b.do === "deletePhoto") { await deletePhoto(at, id); return Response.json({ success: true }); }
    const limit = ({ save: "googleChanges", post: "googlePosts", photo: "googlePhotos" } as const)[String(b.do) as "save" | "post" | "photo"];
    if (!limit) return fail("Not found", 404);
    const post = b.do === "post" ? postToGoogle(b) : null;
    if (typeof post === "string") return fail(post);
    const blocked = await limitGuard(userId, limit);
    if (blocked) return blocked;
    if (b.do === "save") await saveProfile(at, String(b.part || ""), b);
    else {
      const p = await photoLink(userId, file);
      if (typeof p === "string") return fail(p);
      media = p?.id || "";
      if (post) await addPost(at, post, p?.link);
      else if (p) await addPhoto(at, String(b.category || ""), p.link);
      else return fail("Choose a photo first.");
    }
    await incrementUsage(userId, limit);
    return Response.json({ success: true });
  } catch (e) {
    if (media) await CommerceMedia.deleteOne({ _id: media }).catch(() => {});
    return businessFail(e);
  }
}
