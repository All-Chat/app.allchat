/**
 * Uploaded post/ad files have a public link on the live domain (Meta downloads them from there).
 * In the browser, show them from the site you're on instead, so previews work on any domain
 * (including localhost while testing). Other links are returned unchanged.
 */
export function mediaSrc(url?: string | null) {
  if (!url) return "";
  const m = String(url).match(/\/api\/meta\/media\/([a-f0-9]{32}\.(?:jpg|jpeg|png|webp|mp4|mov))(?:[?#].*)?$/i);
  return m ? `/api/meta/media/${m[1]}` : url;
}
