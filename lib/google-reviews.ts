/* eslint-disable @typescript-eslint/no-explicit-any */
/** Google reviews of a business, with the owner's answers (Business Profile Reviews API, v1alpha). */
import { googleAccessFor } from "@/lib/google-workspace";
import { ProviderError } from "@/lib/meetings";

const REVIEWS = "https://businessprofilereviews.googleapis.com/v1alpha";
export type Place = { id: string; name: string; address: string };
export type Review = { id: string; name: string; photo: string; stars: number; text: string; at: string; reply: string; replyState: string; url: string };

async function google(url: string, token: string, method = "GET", body?: unknown) {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  const d: any = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const why = String(d?.error?.message || "");
  // Google gives new projects a quota of 0 until it has approved them
  if (r.status === 429 || /quota|has not been used|is disabled|SERVICE_DISABLED/i.test(why)) throw new ProviderError("Google has not opened its reviews for your Google Cloud project yet. Follow the steps on this page: ask Google for access and enable the three APIs.", 412);
  throw new ProviderError(why || `Google answered with error ${r.status}`, r.status);
}
const token = async (userId: string) => (await googleAccessFor(userId, "reviews")).token;

/** All shops of the Google account. */
export async function places(userId: string): Promise<Place[]> {
  const t = await token(userId), out: Place[] = [];
  const accounts: any[] = (await google("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20", t)).accounts || [];
  for (const a of accounts) {
    let page = "";
    do {
      const p = new URLSearchParams({ readMask: "name,title,storefrontAddress", pageSize: "100", ...(page ? { pageToken: page } : {}) });
      const d = await google(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?${p}`, t);
      for (const l of d.locations || []) {
        const id = String(l.name || "").split("/").pop()!;
        if (!out.some((x) => x.id === id)) out.push({ id, name: l.title || "Business", address: [...(l.storefrontAddress?.addressLines || []), l.storefrontAddress?.locality].filter(Boolean).join(", ") });
      }
      page = d.nextPageToken || "";
    } while (page && out.length < 500);
  }
  return out;
}

const ok = (id: string) => { if (!/^[\w-]{1,200}$/.test(id)) throw new ProviderError("Not found", 404); return id; };

export async function reviews(userId: string, place: string, page = ""): Promise<{ reviews: Review[]; next: string; total: number; average: number }> {
  const t = await token(userId), base = `${REVIEWS}/locations/${ok(place)}`;
  const p = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc", ...(page ? { pageToken: page } : {}) });
  const [d, sum] = await Promise.all([google(`${base}/reviews?${p}`, t), google(`${base}/reviewSummary`, t).catch(() => ({}))]);
  return {
    next: d.nextPageToken || "", total: Number(sum.reviewCount ?? d.totalSize ?? 0), average: Number(sum.averageRating || 0),
    reviews: (d.reviews || []).map((r: any) => ({
      id: String(r.reviewId || String(r.name).split("/").pop()), name: r.reviewer?.displayName || "Google user", photo: /^https:\/\//.test(r.reviewer?.profilePhotoUri || "") ? r.reviewer.profilePhotoUri : "",
      stars: Number(r.starRating) || 0, text: r.comment || "", at: r.createTime || r.updateTime || "", reply: r.reviewReply?.comment || "", replyState: r.reviewReply?.reviewReplyState || "", url: /^https:\/\//.test(r.reviewReplyUrl || "") ? r.reviewReplyUrl : "",
    })),
  };
}

export async function answerReview(userId: string, place: string, review: string, text: string) {
  const url = `${REVIEWS}/locations/${ok(place)}/reviews/${ok(review)}/reply`, t = await token(userId);
  await google(url, t, text ? "PATCH" : "DELETE", text ? { comment: text } : undefined);
}
