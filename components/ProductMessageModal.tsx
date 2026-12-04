/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useState } from "react";
import { Image as ImageIcon, Loader2, ShoppingBag, X } from "lucide-react";

/**
 * Live chat: send a product, a product list or the catalog as a session
 * message (no template; only inside the 24h customer service window).
 */
export default function ProductMessageModal({
  phone,
  whatsappPhoneNumberId,
  onClose,
  onSent,
}: {
  phone: string;
  whatsappPhoneNumberId?: string | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const [kind, setKind] = useState<"product" | "product_list" | "catalog">("product");
  const [catalogues, setCatalogues] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [catalogueId, setCatalogueId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [headerText, setHeaderText] = useState("Our picks for you");
  const [bodyText, setBodyText] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [c, p] = await Promise.all([
          fetch("/api/ecommerce/catalogues").then((r) => r.json()),
          fetch("/api/ecommerce/products").then((r) => r.json()),
        ]);
        const synced = (c.catalogues || []).filter((x: any) => x.metaCatalogId);
        setCatalogues(synced);
        setProducts(p.products || []);
        if (synced[0]) setCatalogueId(synced[0]._id);
      } catch {
        setError("Could not load products.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const catalogue = catalogues.find((c) => c._id === catalogueId);
  const list = useMemo(() => {
    const ids = new Set((catalogue?.productIds || []).map(String));
    return products
      .filter((p) => ids.has(String(p._id)))
      .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
  }, [catalogue, products, query]);

  const max = kind === "product_list" ? 30 : 1;

  const toggle = (id: string) => {
    if (max === 1) return setSelected([id]);
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < max ? [...prev, id] : prev
    );
  };

  const send = async () => {
    setError("");
    setSending(true);
    try {
      const res = await fetch("/api/ecommerce/send-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone,
          kind,
          catalogueId,
          productIds: selected,
          headerText,
          bodyText,
          whatsappPhoneNumberId,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
      onSent();
      onClose();
    } catch (e: any) {
      setError(e?.message || "Could not send.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-4">
          <h3 className="flex items-center gap-2 font-bold text-gray-900">
            <ShoppingBag size={18} className="text-emerald-600" /> Send products
          </h3>
          <button onClick={onClose} className="rounded p-1 text-gray-400 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 text-xs font-semibold">
            {(
              [
                ["product", "One product"],
                ["product_list", "Product list"],
                ["catalog", "Catalog"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => {
                  setKind(k);
                  setSelected((s) => s.slice(0, k === "product_list" ? 30 : 1));
                }}
                className={`rounded-lg py-2 ${kind === k ? "bg-white text-emerald-700 shadow-sm" : "text-gray-600"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
              <Loader2 className="animate-spin" size={16} /> Loading…
            </div>
          ) : catalogues.length === 0 ? (
            <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
              No catalogue is synced to Meta yet. Sync one in E-commerce → Catalogues and connect it in WhatsApp Shop.
            </p>
          ) : (
            <>
              <select
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                value={catalogueId}
                onChange={(e) => {
                  setCatalogueId(e.target.value);
                  setSelected([]);
                }}
              >
                {catalogues.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {kind === "product_list" && (
                <input
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                  maxLength={60}
                  placeholder="Header (required)"
                  value={headerText}
                  onChange={(e) => setHeaderText(e.target.value)}
                />
              )}
              <textarea
                className="min-h-[64px] w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                maxLength={1024}
                placeholder={kind === "product" ? "Message (optional)" : "Message (required)"}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
              />

              <div>
                <p className="mb-1.5 text-xs font-semibold text-gray-600">
                  {kind === "catalog"
                    ? "Thumbnail product (optional)"
                    : kind === "product"
                      ? "Pick a product"
                      : `Pick products (${selected.length}/30)`}
                </p>
                <input
                  className="mb-2 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                  placeholder="Search…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto">
                  {list.map((p) => {
                    const on = selected.includes(String(p._id));
                    return (
                      <button
                        key={p._id}
                        onClick={() => toggle(String(p._id))}
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs ${
                          on ? "border-emerald-500 bg-emerald-50" : "border-gray-200"
                        }`}
                      >
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt="" className="h-9 w-9 rounded-lg object-cover" />
                        ) : (
                          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                            <ImageIcon size={14} />
                          </span>
                        )}
                        <span className="truncate font-semibold text-gray-800">{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && <p className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
          <p className="text-[11px] text-gray-400">
            Product messages only work within 24 hours of the customer’s last message. Outside that window, use a
            commerce template.
          </p>
        </div>

        <div className="border-t border-gray-100 p-4">
          <button
            onClick={send}
            disabled={sending || !catalogueId || (kind !== "catalog" && selected.length === 0)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {sending && <Loader2 size={16} className="animate-spin" />} Send
          </button>
        </div>
      </div>
    </div>
  );
}
