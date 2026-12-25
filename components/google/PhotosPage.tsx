"use client";

import { useState } from "react";
import { Images, Loader2, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import BusinessPage, { ofPlace, useGoogle, Wait } from "@/components/google/Business";
import { card, field, label, mainBtn } from "@/components/ui/Shell";
import type { Photo, Place } from "@/lib/google-business-logic";

const KINDS: Record<string, string> = { EXTERIOR: "Outside", INTERIOR: "Inside", PRODUCT: "Products", AT_WORK: "At work", TEAMS: "Team", FOOD_AND_DRINK: "Food and drink", MENU: "Menu", ADDITIONAL: "Other", COVER: "Cover photo", PROFILE: "Logo" };

function Photos({ place }: { place: Place }) {
  const { data, problem, load } = useGoogle<{ photos: Photo[] }>("photos", place);
  const [category, setCategory] = useState("EXTERIOR"), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(""), [round, setRound] = useState(0);
  const single = category === "COVER" || category === "PROFILE";
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy("add");
    let sent = 0;
    for (const file of single ? files.slice(0, 1) : files) {
      const form = new FormData();
      form.set("data", JSON.stringify({ do: "photo", ...ofPlace(place), category })); form.set("file", file);
      try { await call("/api/google-business", "POST", form); sent++; } catch (err) { toast.error(`${file.name}: ${(err as Error).message}`); break; }
    }
    if (sent) { toast.success(`${sent} ${sent === 1 ? "photo was" : "photos were"} sent to Google. It can take some time until people see ${sent === 1 ? "it" : "them"}.`); setFiles([]); setRound(round + 1); await load(); }
    setBusy("");
  };
  const remove = async (p: Photo) => {
    if (!window.confirm("Delete this photo on Google? This can't be undone.")) return;
    setBusy(p.id);
    try { await call("/api/google-business", "POST", { do: "deletePhoto", ...ofPlace(place), id: p.id }); toast.success("Deleted"); await load(); } catch (err) { toast.error((err as Error).message); }
    setBusy("");
  };
  return (
    <>
      <form onSubmit={add} className={`${card} grid items-end gap-4 sm:grid-cols-[1fr_2fr_auto]`}>
        <label className={label}>What it shows<select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>{Object.entries(KINDS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className={label}>{single ? "Photo" : "Photos, up to 10 at once"} (JPG or PNG, up to 5 MB)<input key={round} required type="file" multiple={!single} accept="image/jpeg,image/png" onChange={(e) => setFiles([...(e.target.files || [])].slice(0, 10))} className={field} /></label>
        <button disabled={!!busy || !files.length} className={mainBtn}>{busy === "add" && <Loader2 size={14} className="animate-spin" />} Put on Google</button>
        <p className="text-xs text-slate-600 sm:col-span-3">Use real photos of your business, at least 720 pixels wide. Everybody can see them.</p>
      </form>
      {!data ? <Wait problem={problem} again={load} /> : !data.photos.length ? <p className={`${card} py-10 text-center text-sm text-slate-600`}>No photos yet. Start with the outside, the inside and your team.</p> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{data.photos.map((p) => (
          <li key={p.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div role="img" aria-label={KINDS[p.category] || "Photo"} className="aspect-square bg-slate-100 bg-cover bg-center" style={{ backgroundImage: `url("${p.url}")` }} />
            <div className="flex items-center gap-2 p-3 text-xs"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{KINDS[p.category] || "Photo"}</p><p className="text-slate-600">{p.views ? `${p.views.toLocaleString("en-IN")} views` : " "}</p></div><button aria-label="Delete this photo" disabled={!!busy} onClick={() => remove(p)} className="rounded-lg p-2 text-red-700 hover:bg-red-50">{busy === p.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}</button></div>
          </li>
        ))}</ul>
      )}
    </>
  );
}
export default function PhotosPage() {
  return <BusinessPage icon={Images} title="Google Photos" description="The photos of your business on Google Search and Maps.">{(p) => <Photos place={p} />}</BusinessPage>;
}
