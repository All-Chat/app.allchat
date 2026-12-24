/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element */
"use client";

/** The start of an Instagram or Facebook workflow: a comment on a post, or a message. Run by lib/social-flow.ts. */
import { createContext, useContext, useEffect, useState } from "react";
import { useReactFlow, type Node } from "reactflow";
import { Check, ImageIcon, Loader2, MessageCircle, MessageSquare, Plus, X } from "lucide-react";
import { api } from "@/components/meta/MetaUI";
import { mediaSrc } from "@/components/meta/mediaSrc";
import { isSocialChannel } from "@/lib/social-channel";

/** The channel chosen at the top of the editor */
export const ChannelContext = createContext<string | null>(null);
export const useSocialChannel = () => {
  const c = useContext(ChannelContext);
  return isSocialChannel(c) ? c! : null;
};

export type CommentStart = { posts: { id: string; text: string; image: string }[]; replies: string[]; oncePerPerson: boolean };
export const emptyComment = (): CommentStart => ({ posts: [], replies: ["Hi {{name}}, please check your messages 😊"], oncePerPerson: true });

const small = "w-full rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-xs text-gray-800 focus:border-amber-400 focus:outline-none nodrag";

function PostPicker({ accountId, chosen, onChange, onClose }: { accountId: string; chosen: CommentStart["posts"]; onChange: (p: CommentStart["posts"]) => void; onClose: () => void }) {
  const [posts, setPosts] = useState<any[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async (after?: string) => {
    setBusy(true);
    try {
      const r = await api(`/api/meta/feed?accountId=${accountId}${after ? `&after=${encodeURIComponent(after)}` : ""}`);
      setPosts((p) => [...(after ? p || [] : []), ...r.posts]);
      setNext(r.next);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);
  const toggle = (p: any) => onChange(chosen.some((c) => c.id === p.id) ? chosen.filter((c) => c.id !== p.id) : [...chosen, { id: p.id, text: String(p.text || "").slice(0, 120), image: p.image || "" }]);
  return (
    <div className="nodrag nowheel mt-2 rounded-xl border border-gray-200 bg-white p-2">
      {error && <p className="p-2 text-[11px] text-red-600">{error}</p>}
      {!posts && !error && <p className="flex justify-center p-4"><Loader2 size={16} className="animate-spin text-amber-600" /></p>}
      {posts?.length === 0 && <p className="p-2 text-[11px] text-gray-500">No posts found.</p>}
      <div className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto">
        {(posts || []).map((p) => {
          const on = chosen.some((c) => c.id === p.id);
          return (
            <button key={p.id} onClick={() => toggle(p)} title={p.text || "Post"} aria-pressed={on} className={`relative aspect-square overflow-hidden rounded-lg border-2 bg-gray-100 text-left ${on ? "border-emerald-500" : "border-transparent hover:border-gray-300"}`}>
              {p.image ? <img src={mediaSrc(p.image)} alt="" className="h-full w-full object-cover" /> : <span className="line-clamp-4 p-1 text-[9px] text-gray-600">{p.text || "Post"}</span>}
              {on && <span className="absolute right-1 top-1 rounded-full bg-emerald-500 p-0.5 text-white"><Check size={10} /></span>}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between">
        {next ? <button disabled={busy} onClick={() => load(next)} className="text-[11px] font-semibold text-gray-500 hover:underline disabled:opacity-50">Show older posts</button> : <span />}
        <button onClick={onClose} className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white">Done</button>
      </div>
    </div>
  );
}

/** Shown in the Triggers box when an Instagram or Facebook account is chosen. */
export function SocialTrigger({ id, data }: { id: string; data: any }) {
  const channel = useSocialChannel();
  const { setNodes } = useReactFlow();
  const [picking, setPicking] = useState(false);
  if (!channel) return null;
  const set = (patch: any) => setNodes((nds: Node[]) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
  const isComment = data.triggerType === "comment";
  const comment: CommentStart = data.comment || emptyComment();
  const change = (patch: Partial<CommentStart>) => set({ comment: { ...comment, ...patch } });
  const start = "flex-1 flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-bold";
  const pill = "rounded-full border px-2.5 py-1 text-[11px] font-semibold";
  const on = "border-amber-400 bg-amber-50 text-amber-800";
  const off = "border-gray-200 bg-white text-gray-500 hover:border-gray-300";

  return (
    <div className="space-y-3 border-b border-gray-100 p-3">
      <div>
        <p className="mb-1.5 text-[11px] font-bold text-gray-600">Start when someone</p>
        <div className="flex gap-1.5">
          <button onClick={() => set({ triggerType: "comment", comment })} aria-pressed={isComment} className={`${start} ${isComment ? on : off}`}><MessageCircle size={13} /> Comments</button>
          <button onClick={() => set({ triggerType: "message" })} aria-pressed={!isComment} className={`${start} ${!isComment ? on : off}`}><MessageSquare size={13} /> Sends a message</button>
        </div>
      </div>
      {isComment && (
        <>
          <div>
            <p className="mb-1.5 text-[11px] font-bold text-gray-600">On which posts</p>
            <div className="flex gap-1.5">
              <button onClick={() => { change({ posts: [] }); setPicking(false); }} className={`${pill} ${!comment.posts.length && !picking ? on : off}`}>Every post</button>
              <button onClick={() => setPicking(!picking)} className={`${pill} ${comment.posts.length || picking ? on : off}`}>{comment.posts.length ? `${comment.posts.length} chosen` : "Choose posts"}</button>
            </div>
            {comment.posts.length > 0 && !picking && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {comment.posts.map((p) => (
                  <span key={p.id} title={p.text} className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-gray-100 text-gray-400">
                    {p.image ? <img src={mediaSrc(p.image)} alt="" className="h-full w-full object-cover" /> : <ImageIcon size={14} />}
                  </span>
                ))}
              </div>
            )}
            {picking && <PostPicker accountId={channel.slice(3)} chosen={comment.posts} onChange={(posts) => change({ posts })} onClose={() => setPicking(false)} />}
          </div>
          <div>
            <p className="text-[11px] font-bold text-gray-600">Answer under the comment <span className="font-normal text-gray-400">(optional)</span></p>
            <p className="mb-1.5 text-[10px] text-gray-400">Everyone can see it. With more than one, a different one is used each time.</p>
            <div className="space-y-1.5">
              {comment.replies.map((r, i) => (
                <div key={i} className="flex items-center gap-1">
                  <input value={r} maxLength={500} onChange={(e) => change({ replies: comment.replies.map((x, j) => (j === i ? e.target.value : x)) })} aria-label={`Answer ${i + 1}`} className={small} />
                  <button onClick={() => change({ replies: comment.replies.filter((_, j) => j !== i) })} aria-label="Remove answer" className="p-1 text-gray-300 hover:text-red-500"><X size={13} /></button>
                </div>
              ))}
              {comment.replies.length < 10 && <button onClick={() => change({ replies: [...comment.replies, ""] })} className="flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline"><Plus size={11} /> Add an answer</button>}
            </div>
          </div>
          <label className="flex items-center gap-2 text-[11px] text-gray-600">
            <input type="checkbox" checked={comment.oncePerPerson} onChange={(e) => change({ oncePerPerson: e.target.checked })} className="h-3.5 w-3.5 accent-emerald-600" />
            Message a person only once for the same post
          </label>
          <p className="rounded-lg bg-sky-50 p-2 text-[10.5px] leading-snug text-sky-800">A comment allows one private message. The next steps go out after the person answers, so end your first message with a question or a button.</p>
        </>
      )}
      <p className="text-[11px] font-bold text-gray-600">{isComment ? "When the comment has" : "When the message has"}</p>
    </div>
  );
}
