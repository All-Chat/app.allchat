/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  MessageCircle, Heart, EyeOff, Eye, Trash2, Reply, Send, ExternalLink, Mail, RefreshCw, ImageOff, ThumbsUp, Share2, X,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, AccountSelect, timeAgo, Spinner, EmptyState, NoAccounts, fmtNum } from "@/components/meta/MetaUI";

export default function CommentsPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const accounts = (status?.accounts || []).filter((a) => a.enabled);
  const [accId, setAccId] = useState<string | null>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [postsBusy, setPostsBusy] = useState(false);
  const [post, setPost] = useState<any | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [cBusy, setCBusy] = useState(false);
  const [onlyWithComments, setOnlyWithComments] = useState(true);

  useEffect(() => {
    if (!accId && accounts.length) setAccId(accounts[0].id);
  }, [accounts, accId]);

  const loadPosts = useCallback(
    async (after?: string) => {
      if (!accId) return;
      setPostsBusy(true);
      try {
        const r = await api(`/api/meta/feed?accountId=${accId}${after ? `&after=${after}` : ""}`);
        setPosts((cur) => (after ? [...cur, ...r.posts] : r.posts));
        setNext(r.next);
      } catch (e: any) {
        show(e.message, "error");
      } finally {
        setPostsBusy(false);
      }
    },
    [accId, show]
  );

  useEffect(() => {
    setPost(null);
    setComments([]);
    setPosts([]);
    loadPosts();
  }, [loadPosts]);

  const loadComments = useCallback(
    async (p: any) => {
      setCBusy(true);
      try {
        const r = await api(`/api/meta/comments?accountId=${accId}&objectId=${p.id}`);
        setComments(r.comments);
      } catch (e: any) {
        show(e.message, "error");
      } finally {
        setCBusy(false);
      }
    },
    [accId, show]
  );

  const openPost = (p: any) => {
    setPost(p);
    loadComments(p);
  };

  const acc = accounts.find((a) => a.id === accId);
  const shown = onlyWithComments ? posts.filter((p) => p.comments > 0) : posts;

  return (
    <MetaPage
      icon={MessageCircle}
      title="Comments"
      description="Read, like, reply to, hide and delete comments on your Facebook and Instagram posts."
      status={status}
      loading={loading}
      wide
      permission="engage"
      actions={
        <button onClick={() => (loadPosts(), post && loadComments(post))} className={btn.secondary}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      }
    >
      {toast}
      {accounts.length === 0 ? (
        <NoAccounts />
      ) : (
        <>
          <AccountSelect accounts={accounts} value={accId} onChange={setAccId} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            {/* Posts */}
            <section className={`${card} flex max-h-[calc(100vh-300px)] min-h-[480px] flex-col`}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="font-semibold text-slate-900">Recent posts</h3>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={onlyWithComments} onChange={(e) => setOnlyWithComments(e.target.checked)} className="accent-emerald-600" />
                  Only with comments
                </label>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {postsBusy && !posts.length ? (
                  <div className="flex justify-center py-12">
                    <Spinner className="h-5 w-5 text-emerald-600" />
                  </div>
                ) : shown.length === 0 ? (
                  <EmptyState icon={MessageCircle} title={posts.length ? "No comments on recent posts" : "No posts yet"} text={posts.length ? "Untick “Only with comments” to see every post." : undefined} />
                ) : (
                  shown.map((p) => (
                    <button key={p.id} onClick={() => openPost(p)} className={`flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left ${post?.id === p.id ? "bg-emerald-50/70" : "hover:bg-slate-50"}`}>
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <ImageOff className="m-5 h-6 w-6 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm text-slate-800">{p.text || <span className="italic text-slate-400">No caption</span>}</p>
                        <p className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                            <MessageCircle className="h-3.5 w-3.5" /> {fmtNum(p.comments)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {acc?.platform === "instagram" ? <Heart className="h-3.5 w-3.5" /> : <ThumbsUp className="h-3.5 w-3.5" />} {fmtNum(p.likes)}
                          </span>
                          {p.shares !== undefined && (
                            <span className="inline-flex items-center gap-1">
                              <Share2 className="h-3.5 w-3.5" /> {fmtNum(p.shares)}
                            </span>
                          )}
                          <span>{timeAgo(p.createdAt)}</span>
                        </p>
                      </div>
                    </button>
                  ))
                )}
                {next && (
                  <div className="p-3 text-center">
                    <button onClick={() => loadPosts(next)} disabled={postsBusy} className={btn.secondary}>
                      {postsBusy && <Spinner />} Load older posts
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Comments */}
            <section className={`${card} flex max-h-[calc(100vh-300px)] min-h-[480px] flex-col`}>
              {!post ? (
                <div className="flex flex-1 items-center justify-center">
                  <EmptyState icon={Reply} title="Choose a post" text="Its comments appear here, newest first." />
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-3">
                    <p className="line-clamp-2 flex-1 text-sm text-slate-700">{post.text || "Post"}</p>
                    <LikeButton key={post.id} accountId={accId!} target={{ objectId: post.id }} show={show} />
                    {post.permalink && (
                      <a href={post.permalink} target="_blank" rel="noreferrer" className={btn.ghost}>
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                    {cBusy ? (
                      <div className="flex justify-center py-12">
                        <Spinner className="h-5 w-5 text-emerald-600" />
                      </div>
                    ) : comments.length === 0 ? (
                      <EmptyState icon={MessageCircle} title="No comments yet" />
                    ) : (
                      comments.map((c) => <CommentItem key={c.id} c={c} accountId={accId!} platform={acc!.platform} show={show} reload={() => loadComments(post)} />)
                    )}
                  </div>
                  <NewComment accountId={accId!} objectId={post.id} show={show} done={() => loadComments(post)} />
                </>
              )}
            </section>
          </div>
        </>
      )}
    </MetaPage>
  );
}

function CommentItem({ c, accountId, platform, show, reload, nested = false }: { c: any; accountId: string; platform: string; show: any; reload: () => void; nested?: boolean }) {
  const [replying, setReplying] = useState<false | "public" | "private">(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const run = async (key: string, fn: () => Promise<any>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      show(ok);
      reload();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const reply = () =>
    run(
      "reply",
      () => api("/api/meta/comments", { method: "POST", json: { accountId, commentId: c.id, message: text, private: replying === "private" } }),
      replying === "private" ? "Private message sent." : "Reply posted."
    ).then(() => (setText(""), setReplying(false)));

  return (
    <div className={`${nested ? "ml-10 mt-2" : ""}`}>
      <div className={`rounded-xl px-3 py-2.5 ${c.hidden ? "bg-slate-50 opacity-70" : nested ? "bg-slate-50" : "bg-white ring-1 ring-slate-100"}`}>
        <div className="flex items-start gap-2.5">
          {c.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.picture} alt="" className="h-8 w-8 shrink-0 rounded-full" />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600">{(c.from || "?").replace("@", "").slice(0, 1).toUpperCase()}</div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs">
              <span className="font-semibold text-slate-900">{c.from}</span> <span className="text-slate-400">· {timeAgo(c.createdAt)}</span>
              {c.hidden && <span className="ml-1.5 rounded bg-slate-200 px-1 text-[10px] font-semibold text-slate-600">Hidden</span>}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-800">{c.text}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-slate-500">
              {c.likes > 0 && (
                <span className="mr-1 inline-flex items-center gap-1 text-xs">
                  <Heart className="h-3 w-3" /> {c.likes}
                </span>
              )}
              <LikeButton accountId={accountId} target={{ commentId: c.id }} liked={c.liked} show={show} />
              {!nested && (
                <button onClick={() => setReplying(replying === "public" ? false : "public")} className={btn.ghost}>
                  <Reply className="h-3.5 w-3.5" /> Reply
                </button>
              )}
              {!nested && (
                <button onClick={() => setReplying(replying === "private" ? false : "private")} className={btn.ghost} title="Send this person a private message">
                  <Mail className="h-3.5 w-3.5" /> Message
                </button>
              )}
              {c.canHide && (
                <button
                  onClick={() => run("hide", () => api("/api/meta/comments", { method: "PATCH", json: { accountId, commentId: c.id, hidden: !c.hidden } }), c.hidden ? "Comment visible again." : "Comment hidden.")}
                  className={btn.ghost}
                  disabled={!!busy}
                >
                  {busy === "hide" ? <Spinner className="h-3.5 w-3.5" /> : c.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {c.hidden ? "Unhide" : "Hide"}
                </button>
              )}
              {!confirmDel ? (
                <button onClick={() => setConfirmDel(true)} className={`${btn.ghost} hover:text-rose-600`}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-700">
                  Delete for good?
                  <button
                    onClick={() => run("del", () => api(`/api/meta/comments?accountId=${accountId}&commentId=${c.id}`, { method: "DELETE" }), "Comment deleted.")}
                    className="font-bold underline"
                  >
                    Yes
                  </button>
                  <button onClick={() => setConfirmDel(false)}>
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
        {replying && (
          <div className="mt-2 flex gap-2 pl-10">
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && text.trim() && reply()}
              placeholder={replying === "private" ? `Private message to ${c.from} (sent to their inbox)` : `Reply publicly to ${c.from}`}
              className={`${input} py-2`}
            />
            <button onClick={reply} disabled={!text.trim() || busy === "reply"} className={btn.primary}>
              {busy === "reply" ? <Spinner /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        )}
        {replying === "private" && <p className="mt-1 pl-10 text-[11px] text-slate-400">Meta allows one private reply per comment, within 7 days{platform === "instagram" ? "" : ""}.</p>}
      </div>
      {(c.replies || []).map((r: any) => (
        <CommentItem key={r.id} c={r} accountId={accountId} platform={platform} show={show} reload={reload} nested />
      ))}
    </div>
  );
}

/** Instagram doesn't tell which posts the account liked before, so there the button starts as "Like". */
function LikeButton({ accountId, target, liked = false, show }: { accountId: string; target: { objectId?: string; commentId?: string }; liked?: boolean; show: any }) {
  const [on, setOn] = useState(liked);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      await api("/api/meta/comments", { method: "PUT", json: { accountId, ...target, like: !on } });
      setOn(!on);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button onClick={toggle} disabled={busy} aria-pressed={on} className={btn.ghost}>
      {busy ? <Spinner className="h-3.5 w-3.5" /> : <Heart className={`h-3.5 w-3.5 ${on ? "fill-rose-500 text-rose-500" : ""}`} />} {on ? "Liked" : "Like"}
    </button>
  );
}

function NewComment({ accountId, objectId, show, done }: { accountId: string; objectId: string; show: any; done: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const post = async () => {
    setBusy(true);
    try {
      await api("/api/meta/comments", { method: "POST", json: { accountId, objectId, message: text } });
      setText("");
      show("Comment posted.");
      done();
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex gap-2 border-t border-slate-100 p-3">
      <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && post()} placeholder="Comment on this post as your account…" className={input} />
      <button onClick={post} disabled={!text.trim() || busy} className={btn.primary}>
        {busy ? <Spinner /> : <Send className="h-4 w-4" />}
      </button>
    </div>
  );
}
