"use client";

import { useState } from "react";
import { ExternalLink, Loader2, PenSquare, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import BusinessPage, { ofPlace, dayText, useGoogle, Wait } from "@/components/google/Business";
import { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import { POST_BUTTONS, POST_TYPES, type Place, type Post } from "@/lib/google-business-logic";

const EMPTY = { type: "STANDARD", text: "", button: "", url: "", title: "", from: "", to: "", code: "", terms: "", when: "" };
const STATE: Record<string, [string, string]> = { LIVE: ["On Google", "bg-emerald-100 text-emerald-900"], PROCESSING: ["Google is checking it", "bg-amber-100 text-amber-900"], REJECTED: ["Google did not accept it", "bg-red-100 text-red-900"], SCHEDULED: ["Planned", "bg-sky-100 text-sky-900"] };

function Posts({ place }: { place: Place }) {
  const { data, problem, load } = useGoogle<{ posts: Post[] }>("posts", place);
  const [f, setF] = useState(EMPTY), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(""), [round, setRound] = useState(0);
  const on = (k: keyof typeof EMPTY) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy("send");
    const form = new FormData();
    form.set("data", JSON.stringify({ do: "post", ...ofPlace(place), ...f, when: f.when ? new Date(f.when).toISOString() : "" }));
    if (file) form.set("file", file);
    try { await call("/api/google-business", "POST", form); toast.success(f.when ? "Your post is planned" : "Your post was sent to Google"); setF(EMPTY); setFile(null); setRound(round + 1); load(); } catch (err) { toast.error((err as Error).message); }
    setBusy("");
  };
  const remove = async (p: Post) => {
    if (!window.confirm("Delete this post on Google? This can't be undone.")) return;
    setBusy(p.id);
    try { await call("/api/google-business", "POST", { do: "deletePost", ...ofPlace(place), id: p.id }); toast.success("Deleted"); await load(); } catch (err) { toast.error((err as Error).message); }
    setBusy("");
  };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <form onSubmit={send} className={`${card} space-y-4`}>
        <h2 className="font-bold">New post</h2>
        <div className="flex flex-wrap gap-2">{Object.entries(POST_TYPES).map(([id, name]) => <button key={id} type="button" aria-pressed={f.type === id} onClick={() => setF({ ...f, type: id })} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${f.type === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{name}</button>)}</div>
        {f.type !== "STANDARD" && <><label className={label}>Title<input required maxLength={58} {...on("title")} placeholder={f.type === "OFFER" ? "20% off this week" : "Open day"} className={field} /></label><div className="grid grid-cols-2 gap-3"><label className={label}>First day<input required type="date" {...on("from")} className={field} /></label><label className={label}>Last day<input required type="date" min={f.from} {...on("to")} className={field} /></label></div></>}
        <label className={label}>Text<textarea required rows={5} maxLength={1500} {...on("text")} className={field} /><span className="mt-1 block font-normal text-slate-600">{f.text.length} of 1,500. Don&apos;t write a phone number here, Google often rejects that. Use the button &quot;Call now&quot;.</span></label>
        {f.type === "OFFER" ? <div className="grid gap-3 sm:grid-cols-2"><label className={label}>Code (if you have one)<input maxLength={57} {...on("code")} className={field} /></label><label className={label}>Link (if you have one)<input {...on("url")} placeholder="https://" className={field} /></label><label className={`${label} sm:col-span-2`}>Rules of the offer<input maxLength={999} {...on("terms")} className={field} /></label></div>
          : <div className="grid gap-3 sm:grid-cols-2"><label className={label}>Button<select {...on("button")} className={field}>{Object.entries(POST_BUTTONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>{f.button && f.button !== "CALL" && <label className={label}>Link of the button<input required {...on("url")} placeholder="https://" className={field} /></label>}</div>}
        <label className={label}>Photo (JPG or PNG, up to 5 MB)<input key={round} type="file" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} className={field} /></label>
        <label className={label}>Send later (leave empty for now)<input type="datetime-local" {...on("when")} className={field} /></label>
        <button disabled={!!busy} className={mainBtn}>{busy === "send" && <Loader2 size={14} className="animate-spin" />} {f.when ? "Plan the post" : "Post on Google"}</button>
        <p className="text-xs text-slate-600">Everybody can see your post on Google.</p>
      </form>
      <section className="space-y-3">
        <h2 className="font-bold">Your posts</h2>
        {!data ? <Wait problem={problem} again={load} /> : !data.posts.length ? <p className={`${card} py-10 text-center text-sm text-slate-600`}>No posts yet.</p> : data.posts.map((p) => {
          const [state, color] = STATE[p.state] || (p.when && Date.parse(p.when) > Date.parse(p.at) && p.state !== "LIVE" ? STATE.SCHEDULED : ["Sent", "bg-slate-100 text-slate-800"]);
          return (
            <article key={p.id} className={`${card} space-y-2`}>
              <div className="flex flex-wrap items-center gap-2 text-xs"><span className={`rounded-full px-2.5 py-1 font-semibold ${color}`}>{state}</span><span className="font-semibold text-slate-700">{POST_TYPES[p.type as keyof typeof POST_TYPES] || "Post"}</span><span className="ml-auto text-slate-600">{dayText(p.when || p.at)}</span></div>
              {p.photo && <div role="img" aria-label="Photo of the post" className="aspect-[4/3] w-full rounded-xl bg-slate-100 bg-cover bg-center" style={{ backgroundImage: `url("${p.photo}")` }} />}
              {p.title && <p className="font-bold">{p.title}</p>}
              <p className="whitespace-pre-wrap break-words text-sm">{p.text}</p>
              <div className="flex flex-wrap gap-2 pt-1">{p.link && <a href={p.link} target="_blank" rel="noopener noreferrer" className={`${plainBtn} !py-1.5`}><ExternalLink size={14} /> Open</a>}<button disabled={!!busy} onClick={() => remove(p)} className={`${plainBtn} !py-1.5 !text-red-700`}>{busy === p.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete</button></div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
export default function PostsPage() {
  return <BusinessPage icon={PenSquare} title="Google Posts" description="Show news, offers and events on your Google profile.">{(p) => <Posts place={p} />}</BusinessPage>;
}
