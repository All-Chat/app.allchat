"use client";

/** Automatic STOP: which words take a customer out of offers, and the answers. */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import Switch from "@/components/ui/Switch";
import { call } from "@/components/chat/ChatTools";

type Options = { stopOn: boolean; stopWords: string[]; startWords: string[]; stopReply: string; startReply: string };
type Form = Omit<Options, "stopWords" | "startWords"> & { stopWords: string; startWords: string };
const toForm = (o: Options): Form => ({ ...o, stopWords: o.stopWords.join(", "), startWords: o.startWords.join(", ") });
const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900";
const label = "block text-xs font-semibold text-slate-700";

export default function StopWordsCard() {
  const [form, setForm] = useState<Form | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call<{ success: boolean; options: Options; canEdit: boolean }>("/api/chat-options").then((r) => { setForm(toForm(r.options)); setCanEdit(r.canEdit); }).catch((e) => toast.error(e.message));
  }, []);
  if (!form) return null;
  const save = async (next: Form) => {
    setBusy(true);
    try {
      const { stopOn, stopWords, startWords, stopReply, startReply } = next;
      setForm(toForm((await call<{ success: boolean; options: Options }>("/api/chat-options", "PUT", { stopOn, stopWords, startWords, stopReply, startReply })).options));
      toast.success(stopOn ? "Saved. Automatic STOP is on." : "Saved. Automatic STOP is off.");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <Switch on={form.stopOn} disabled={busy || !canEdit} onChange={(stopOn) => save({ ...form, stopOn })} label="Automatic STOP" hint="A customer who writes one of these words gets no more campaigns. You can still answer them in Live Chat." />
      {form.stopOn && (
        <form onSubmit={(e) => { e.preventDefault(); save(form); }}>
          <fieldset disabled={busy || !canEdit} className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Words that stop offers<input value={form.stopWords} onChange={(e) => setForm({ ...form, stopWords: e.target.value })} className={field} /></label>
            <label className={label}>Words that start them again<input value={form.startWords} onChange={(e) => setForm({ ...form, startWords: e.target.value })} className={field} /></label>
            <label className={label}>Answer after STOP<textarea rows={2} maxLength={1000} value={form.stopReply} onChange={(e) => setForm({ ...form, stopReply: e.target.value })} className={field} /></label>
            <label className={label}>Answer after START<textarea rows={2} maxLength={1000} value={form.startReply} onChange={(e) => setForm({ ...form, startReply: e.target.value })} className={field} /></label>
          </fieldset>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">Put a comma between words. The message must be only that word. Leave an answer empty to send nothing.</p>
            {canEdit && <button disabled={busy} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin" />} Save</button>}
          </div>
        </form>
      )}
      {!canEdit && <p className="text-xs text-slate-600">Only the main account can change this.</p>}
    </section>
  );
}
