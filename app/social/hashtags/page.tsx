/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { ExternalLink, Hash, Heart, ImageOff, MessageCircle, Search } from "lucide-react";
import { MetaPage, useMetaStatus, useToast, useAccount, api, card, btn, input, AccountSelect, timeAgo, Spinner, EmptyState, NoAccounts, fmtNum } from "@/components/meta/MetaUI";

export default function HashtagsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { accounts, acc, setId } = useAccount(status, "instagram");
  const [tag, setTag] = useState("");
  const [shown, setShown] = useState<{ tag: string; kind: "top" | "recent"; accountId: string } | null>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async (want: { tag: string; kind: "top" | "recent"; accountId: string }, after?: string) => {
    setBusy(true);
    try {
      const r = await api(`/api/meta/hashtags?${new URLSearchParams({ ...want, ...(after ? { after } : {}) })}`);
      setPosts((cur) => (after ? [...cur, ...r.posts] : r.posts));
      setNext(r.next);
      setShown(want);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MetaPage icon={Hash} title="Hashtag Search" description="See which public Instagram posts do well with a hashtag, for ideas for your own posts." status={status} loading={loading} wide>
      {toast}
      {!acc ? (
        <NoAccounts platform="instagram" />
      ) : (
        <>
          <AccountSelect accounts={accounts} value={acc.id} onChange={setId} />
          <form
            className={`${card} flex flex-wrap gap-2 p-4`}
            onSubmit={(e) => {
              e.preventDefault();
              load({ tag: tag.trim(), kind: shown?.kind || "top", accountId: acc.id });
            }}
          >
            <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="#weddingcakes" aria-label="Hashtag" className={`${input} min-w-[200px] flex-1`} />
            <button disabled={busy || !tag.trim()} className={btn.primary}>
              {busy ? <Spinner /> : <Search className="h-4 w-4" />} Search
            </button>
            <p className="w-full text-xs text-slate-500">Instagram allows 30 different hashtags in 7 days for each account. It does not tell who made a post; open it to see.</p>
          </form>
          {shown && (
            <div className="flex gap-2">
              {(["top", "recent"] as const).map((k) => (
                <button key={k} disabled={busy} aria-pressed={shown.kind === k} onClick={() => load({ ...shown, kind: k })} className={shown.kind === k ? btn.primary : btn.secondary}>
                  {k === "top" ? "Most popular" : "Newest"}
                </button>
              ))}
            </div>
          )}
          {shown && !posts.length ? (
            <div className={card}>
              <EmptyState icon={Hash} title={`No posts found for #${shown.tag.replace(/^#/, "")}`} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {posts.map((p) => (
                <a key={p.id} href={p.permalink} target="_blank" rel="noreferrer" className={`${card} overflow-hidden hover:border-emerald-200`}>
                  <div className="flex aspect-square items-center justify-center bg-slate-100">
                    {!p.media ? (
                      <ImageOff className="h-8 w-8 text-slate-300" />
                    ) : p.video ? (
                      <video src={p.media} preload="metadata" muted playsInline className="h-full w-full object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.media} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-3 text-sm text-slate-700">{p.text || "No caption"}</p>
                    <p className="mt-2 flex items-center gap-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5" /> {p.likes === null ? "Hidden" : fmtNum(p.likes)}</span>
                      <span className="inline-flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5" /> {fmtNum(p.comments)}</span>
                      <span>{timeAgo(p.createdAt)}</span>
                      <ExternalLink className="ml-auto h-3.5 w-3.5" />
                    </p>
                  </div>
                </a>
              ))}
            </div>
          )}
          {shown && next && (
            <div className="text-center">
              <button onClick={() => load(shown, next)} disabled={busy} className={btn.secondary}>{busy && <Spinner />} Load more</button>
            </div>
          )}
        </>
      )}
    </MetaPage>
  );
}
