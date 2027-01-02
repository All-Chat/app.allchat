/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { Film, Search, ShoppingBag, X } from "lucide-react";
import { mediaSrc } from "./mediaSrc";
import { api, btn, input, Spinner } from "./MetaUI";
import { IG_PRODUCTS_TOTAL, igProductMax } from "@/lib/ig-limits";

export type ProductTag = { id: string; name: string; x?: number; y?: number };
type Media = { url: string; type: "image" | "video"; products?: ProductTag[] };
type Found = { id: string; name: string; image: string };

/** Tag products of the Instagram shop: choose a product, then click the photo to move its tag. Videos have no position. */
export default function TagProducts({ accountId, media, onChange }: { accountId: string | null; media: Media[]; onChange: (index: number, products: ProductTag[]) => void }) {
  const [picked, setPicked] = useState(0);
  const [moving, setMoving] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const at = Math.min(picked, Math.max(0, media.length - 1));
  const m = media[at];
  const tags = m?.products || [];
  const all = media.flatMap((x) => x.products || []);
  const max = igProductMax(media.length);

  const search = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api(`/api/meta/products?accountId=${accountId}&q=${encodeURIComponent(q.trim())}`);
      setFound(r.products);
      if (!r.eligible) setError("This Instagram account has no approved Instagram Shop yet. Set one up in Meta Commerce Manager, then products can be tagged.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const add = (p: Found) => {
    if (all.some((t) => t.id === p.id)) return setError("This product is already tagged in the post.");
    if (tags.length >= max || all.length >= IG_PRODUCTS_TOTAL) return setError(`You can tag up to ${max} products here, and ${IG_PRODUCTS_TOTAL} in the whole post.`);
    setError("");
    // Spread new tags so they don't cover each other
    onChange(at, [...tags, { id: p.id, name: p.name, ...(m.type === "image" ? { x: 0.5, y: 0.15 + ((tags.length * 0.14) % 0.75) } : {}) }]);
    setMoving(p.id);
  };

  return (
    <div>
      <h3 className="flex items-center gap-2 font-semibold text-slate-900">
        <ShoppingBag className="h-4 w-4 text-pink-600" /> Tag products <span className="text-sm font-normal text-slate-500">(Instagram Shop, optional)</span>
      </h3>
      {!m || !accountId ? (
        <p className="mt-1 text-sm text-slate-500">{!m ? "Add a photo or video first, then tag products on it." : "Choose only one Instagram account: products belong to its shop."}</p>
      ) : (
        <>
          {media.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto p-1">
              {media.map((x, i) => (
                <button
                  key={x.url + i}
                  type="button"
                  aria-label={`Tag products on item ${i + 1}`}
                  aria-pressed={i === at}
                  onClick={() => (setPicked(i), setMoving(null))}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100 ring-2 ${i === at ? "ring-emerald-500" : "ring-transparent"}`}
                >
                  {x.type === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaSrc(x.url)} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Film className="mx-auto h-5 w-5 text-slate-500" />
                  )}
                  {!!x.products?.length && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[10px] font-bold text-white">{x.products.length}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="mt-3 grid items-start gap-4 sm:grid-cols-2">
            {m.type === "image" && (
              <div>
                <div className="flex justify-center rounded-xl bg-slate-100">
                  <div
                    className={`relative ${moving ? "cursor-crosshair" : ""}`}
                    onClick={(e) => {
                      if (!moving) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                      const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
                      onChange(at, tags.map((t) => (t.id === moving ? { ...t, x, y } : t)));
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaSrc(m.url)} alt="Photo to tag products on" className="block max-h-80 max-w-full" />
                    {tags.map((t) => (
                      <span
                        key={t.id}
                        className={`pointer-events-none absolute max-w-[140px] -translate-x-1/2 -translate-y-1/2 truncate rounded-md px-2 py-1 text-xs font-semibold text-white ${t.id === moving ? "bg-emerald-700" : "bg-black/75"}`}
                        style={{ left: `${(t.x ?? 0.5) * 100}%`, top: `${(t.y ?? 0.5) * 100}%` }}
                      >
                        {t.name}
                      </span>
                    ))}
                  </div>
                </div>
                {tags.length > 0 && <p className="mt-1.5 text-xs text-slate-500">Choose a product in the list, then click the photo to put its tag there.</p>}
              </div>
            )}
            <div>
              <div className="flex gap-2">
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    if (!busy) search();
                  }}
                  placeholder="Product name or SKU"
                  aria-label="Search a product"
                  className={input}
                />
                <button type="button" onClick={search} disabled={busy} className={btn.secondary}>
                  {busy ? <Spinner /> : <Search className="h-4 w-4" />} Search
                </button>
              </div>
              {error && <p role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p>}
              {found && !found.length && !error && <p className="mt-2 text-xs text-slate-500">No approved product found.</p>}
              {!!found?.length && (
                <div className="mt-2 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {found.map((p) => (
                    <button key={p.id} type="button" onClick={() => add(p)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image ? <img src={p.image} alt="" className="h-8 w-8 rounded object-cover" /> : <ShoppingBag className="h-8 w-8 p-1.5 text-slate-400" />}
                      <span className="truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span key={t.id} className={`inline-flex items-center gap-1 rounded-full py-1 pl-2.5 pr-1 text-xs font-semibold ${t.id === moving ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                      <button type="button" onClick={() => setMoving(t.id)} className="max-w-[160px] truncate">{t.name}</button>
                      <button type="button" aria-label={`Remove ${t.name}`} onClick={() => onChange(at, tags.filter((x) => x.id !== t.id))} className="rounded-full p-0.5 hover:bg-slate-200">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
