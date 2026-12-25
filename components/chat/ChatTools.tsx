"use client";

/** Live Chat helpers: quick replies, private notes, AI switch, AI help, and template sending. */
import { renderWhatsApp } from "@/components/WhatsAppText";
import { fillName, fillTemplate } from "@/components/chat/fill";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, ClipboardList, Clock3, ContactRound, FileText, IndianRupee, Loader2, Lock, MapPin, Megaphone, MousePointerClick, Pause, Pencil, Play, Plus, ReceiptText, Search, Sparkles, StickyNote, TicketCheck, Trash2, Upload, WandSparkles, X, Zap } from "lucide-react";
import { toast } from "react-toastify";

export type ChatNote = { _id: string; text: string; authorName: string; mine: boolean; createdAt: string };

export type ChatContext = {
  windowEndsAt: string | null;
  hasReplied: boolean;
  agentActive: boolean;
  hasProvider: boolean;
  aiPaused: boolean;
  pausedByName: string;
  done?: boolean;
  doneByName?: string;
  blocked?: boolean;
  blockedByName?: string;
  ad: { headline?: string; body?: string; sourceId?: string; sourceUrl?: string; sourceType?: string; clickedAt: string } | null;
  notes: ChatNote[];
  scheduled?: { _id: string; text: string; sendAt: string; status: "pending" | "sending" | "failed"; error: string; createdByName: string }[];
  /** Tickets of this customer that are not solved */
  tickets?: { _id: string; no: number; title: string; urgent: boolean }[];
  /** "Remind me later" */
  later?: { until: string; note: string } | null;
  /** Tell the customer when we are typing */
  showTyping?: boolean;
  /** Calling is switched on for this number, and allowed for this account */
  canCall?: boolean;
  payments?: { _id: string; amount: number; note: string; url: string; status: "PENDING" | "PAID" | "CANCELLED" | "EXPIRED"; createdAt: string; paidAt: string | null }[];
};

type Answer = { success: boolean; message?: string } & Record<string, unknown>;

export async function call<T extends Answer>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    ...(body instanceof FormData ? { body } : body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({ success: false, message: "Something went wrong. Please try again." }));
  if (!data.success) throw new Error(data.message || "Something went wrong. Please try again.");
  return data as T;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/** Loads the open chat's details and refreshes them every 10 seconds. */
export function useChatContext(phone: string | null, number: string) {
  const [state, setState] = useState<{ key: string; data: ChatContext } | null>(null);
  const key = phone && number ? `${number}:${phone}` : "";
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  }, [key]);

  const reload = useCallback(async () => {
    if (!key) return;
    try {
      const data = await call<Answer & ChatContext>(`/api/chat/context?phone=${phone}&number=${encodeURIComponent(number)}`);
      if (keyRef.current === key) setState({ key, data });
    } catch {
      /* keep what is on screen; the next refresh tries again */
    }
  }, [key, phone, number]);

  useEffect(() => {
    const first = setTimeout(reload, 0);
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [reload]);

  return { context: state && state.key === key ? state.data : null, reload };
}

export function windowText(context: ChatContext | null): string {
  if (!context) return "";
  if (!context.windowEndsAt) return context.hasReplied ? "24-hour chat window closed" : "Has not messaged you yet";
  const min = Math.max(1, Math.round((new Date(context.windowEndsAt).getTime() - Date.now()) / 60000));
  return `Chat open for ${min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`}`;
}

/* ------------------------------------------------------------ banners */

export function AiSwitch({ context, phone, number, onChange }: { context: ChatContext | null; phone: string; number: string; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!context || (!context.agentActive && !context.aiPaused)) return null;
  const paused = context.aiPaused;
  const toggle = async () => {
    setBusy(true);
    try {
      await call("/api/chat/ai-pause", "POST", { phone, number, paused: !paused });
      toast.success(paused ? "AI will reply in this chat again" : "AI stopped for this chat. You can take over.");
      onChange();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      onClick={toggle}
      disabled={busy}
      title={paused ? "AI is paused for this chat. Click to turn it on again." : "Stop the AI Agent in this chat only"}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-60 ${
        paused ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100" : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
      }`}
    >
      {busy ? <Loader2 size={13} className="animate-spin" /> : paused ? <Play size={13} /> : <Pause size={13} />}
      {paused ? "Resume AI" : "Pause AI"}
    </button>
  );
}

export function ChatBanners({ context, onTemplate }: { context: ChatContext | null; onTemplate: () => void }) {
  if (!context) return null;
  return (
    <>
      {context.blocked && (
        <div className="z-20 border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-800">
          You blocked this customer{context.blockedByName ? ` (${context.blockedByName})` : ""}. They can&apos;t write to this number. Unblock them in the menu at the top to write again.
        </div>
      )}
      {!!context.tickets?.length && (
        <div className="z-20 flex items-center gap-2 border-b border-violet-200 bg-violet-50 px-4 py-2 text-xs text-violet-900">
          <TicketCheck size={14} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate"><b>Ticket {context.tickets[0].no}{context.tickets[0].urgent && " (urgent)"}:</b> {context.tickets[0].title}{context.tickets.length > 1 && ` and ${context.tickets.length - 1} more`}</span>
          <a href="/tickets" className="shrink-0 font-bold underline">Open</a>
        </div>
      )}
      {context.ad && (
        <div className="z-20 flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-800">
          <Megaphone size={14} className="shrink-0" />
          <span className="min-w-0 truncate">
            <b>Came from your {context.ad.sourceType === "post" ? "post" : "ad"}:</b> {context.ad.headline || context.ad.body || context.ad.sourceId}
            <span className="text-sky-600"> · {new Date(context.ad.clickedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
          </span>
        </div>
      )}
      {context.aiPaused && (
        <div className="z-20 flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-800">
          <Bot size={14} className="shrink-0" /> AI is paused in this chat{context.pausedByName ? ` by ${context.pausedByName}` : ""}.
        </div>
      )}
      {!context.windowEndsAt && !context.blocked && (
        <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          <span>
            {context.hasReplied ? "This person last messaged more than 24 hours ago." : "This person has not messaged you yet."} WhatsApp only allows an approved template until they reply.
          </span>
          <button onClick={onTemplate} className="rounded-full bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-700">
            Send template
          </button>
        </div>
      )}
    </>
  );
}

export function NoteBubble({ note, onDelete }: { note: ChatNote; onDelete: (id: string) => void }) {
  return (
    <div className="group my-1.5 flex justify-center">
      <div className="max-w-[85%] rounded-xl border border-yellow-300 bg-yellow-100 px-3 py-2 shadow-sm sm:max-w-[65%]">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-yellow-800">
          <Lock size={10} /> Private note · {note.authorName || "Team"}
          <button onClick={() => onDelete(note._id)} aria-label="Delete note" title="Delete note" className="ml-auto pl-3 text-yellow-700 opacity-60 hover:text-red-600 hover:opacity-100">
            <Trash2 size={12} />
          </button>
        </p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-yellow-950">{note.text}</p>
        <p className="mt-0.5 text-right text-[10px] text-yellow-700">{new Date(note.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- composer tools */

type Quick = { _id: string; title: string; text: string };

export function ComposerTools({
  context,
  phone,
  number,
  contactName,
  text,
  setText,
  noteMode,
  setNoteMode,
  onTemplate,
  onLater,
  onPayment,
  onLocation,
  onContact,
  onQuote,
  onForm,
  onChoices,
}: {
  context: ChatContext | null;
  phone: string;
  number: string;
  contactName: string;
  text: string;
  setText: (t: string) => void;
  noteMode: boolean;
  setNoteMode: (v: boolean) => void;
  onTemplate: () => void;
  onLater: () => void;
  onPayment: () => void;
  onLocation: () => void;
  onContact: () => void;
  onQuote: () => void;
  onForm: () => void;
  onChoices: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Quick[] | null>(null);
  const [form, setForm] = useState<{ id?: string; title: string; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  /** On a phone only the first tools are shown */
  const [more, setMore] = useState(false);
  const [summary, setSummary] = useState("");
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  }, [text]);

  const load = async () => {
    try {
      setList((await call<Answer & { replies: Quick[] }>("/api/chat/quick-replies")).replies);
    } catch (e) {
      toast.error(errorText(e));
      setList((l) => l || []);
    }
  };

  // Typing "/" in the message box opens the saved replies, like WhatsApp Business.
  const slash = !noteMode && text.startsWith("/") ? text.slice(1).toLowerCase() : null;
  const visible = open || slash !== null;
  useEffect(() => {
    if (!visible || list) return;
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [visible, list]);

  const shown = (list || []).filter((q) => !slash || `${q.title} ${q.text}`.toLowerCase().includes(slash));

  const use = (q: Quick) => {
    const filled = fillName(q.text, contactName);
    setText(slash !== null || !text.trim() ? filled : `${text.trimEnd()} ${filled}`);
    setNoteMode(false);
    setOpen(false);
  };

  const save = async () => {
    if (!form) return;
    setBusy("save");
    try {
      await call("/api/chat/quick-replies", "POST", form);
      setForm(null);
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const remove = async (q: Quick) => {
    if (!window.confirm(`Delete the quick reply "${q.title}" for your whole team?`)) return;
    try {
      await call(`/api/chat/quick-replies?id=${q._id}`, "DELETE");
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const assist = async (mode: "reply" | "summary") => {
    setBusy(mode);
    const before = text;
    try {
      const r = await call<Answer & { text: string }>("/api/chat/assist", "POST", { phone, number, mode });
      if (typeof r.from === "string" && textRef.current === before) toast.info(r.from);
      if (mode === "summary") setSummary(r.text);
      else if (textRef.current !== before) toast.info("You started typing, so the suggested reply was not added.");
      else {
        setNoteMode(false);
        setText(r.text);
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  /** The AI writes the text in the box better; the old one can be brought back */
  const improve = async (mode: "fix" | "friendly" | "short") => {
    const before = text;
    setBusy("improve");
    try {
      const r = await call<Answer & { text: string }>("/api/chat/assist", "POST", { number, mode, text });
      if (textRef.current !== before) toast.info("You kept typing, so the text was not changed.");
      else if (r.text.trim() === before.trim()) toast.info("Your text is already good.");
      else { setText(r.text); toast.success(<span>Changed. <button className="font-bold underline" onClick={() => setText(before)}>Bring my text back</button></span>); }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const saveSummary = async () => {
    setBusy("note");
    try {
      await call("/api/chat/notes", "POST", { phone, text: `Summary\n${summary}`.slice(0, 2000) });
      toast.success("Saved as a private note");
      setSummary("");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const chip = "flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50";
  const plain = "border-gray-200 bg-white text-gray-600 hover:border-emerald-300 hover:text-emerald-700";
  const spin = <Loader2 size={13} className="animate-spin" />;

  return (
    <div className="mb-2">
      {summary && (
        <div className="mb-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-[13px] text-violet-950">
          <div className="mb-1 flex items-center gap-2 text-xs font-bold text-violet-700">
            <Sparkles size={13} /> Chat summary
            <button onClick={saveSummary} disabled={busy === "note"} className="ml-auto rounded-full bg-violet-600 px-2.5 py-0.5 text-white hover:bg-violet-700 disabled:opacity-60">
              Save as note
            </button>
            <button onClick={() => setSummary("")} aria-label="Close summary"><X size={14} /></button>
          </div>
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap">{summary}</p>
        </div>
      )}

      {visible && (
        <div className="mb-2 rounded-xl border border-gray-200 bg-white p-2 shadow-lg">
          <div className="flex items-center justify-between px-1 pb-1.5">
            <p className="text-xs font-bold text-gray-700">Quick replies <span className="font-normal text-gray-400">· shared with your team</span></p>
            <div className="flex gap-1">
              <button onClick={() => setForm({ title: "", text: slash === null ? text : "" })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50"><Plus size={13} /> New</button>
              {open && <button onClick={() => { setOpen(false); setForm(null); }} aria-label="Close quick replies" className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"><X size={14} /></button>}
            </div>
          </div>
          {form ? (
            <div className="space-y-2 p-1">
              <input value={form.title} maxLength={60} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Short name, e.g. Price list" aria-label="Quick reply name" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-400 focus:outline-none" />
              <textarea value={form.text} maxLength={4000} rows={3} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Reply text. Write {{name}} for the customer's name, *bold* or _italic_." aria-label="Quick reply text" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-400 focus:outline-none" />
              <div className="flex justify-end gap-2">
                <button onClick={() => setForm(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-500 hover:bg-gray-100">Cancel</button>
                <button onClick={save} disabled={!form.text.trim() || busy === "save"} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">Save</button>
              </div>
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto">
              {!list && <div className="flex justify-center py-4 text-emerald-600">{spin}</div>}
              {list && !shown.length && <p className="px-2 py-3 text-xs text-gray-400">{list.length ? "No quick reply matches." : "No quick replies yet. Click New to save your first one."}</p>}
              {shown.map((q) => (
                <div key={q._id} className="flex items-center gap-1 rounded-lg hover:bg-gray-50">
                  <button onClick={() => use(q)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
                    <span className="block truncate text-xs font-bold text-gray-800">{q.title}</span>
                    <span className="block truncate text-xs text-gray-500">{renderWhatsApp(fillName(q.text, contactName))}</span>
                  </button>
                  <button onClick={() => setForm({ id: q._id, title: q.title, text: q.text })} aria-label={`Edit ${q.title}`} className="p-1.5 text-gray-400 hover:text-gray-700"><Pencil size={13} /></button>
                  <button onClick={() => remove(q)} aria-label={`Delete ${q.title}`} className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={`flex flex-wrap gap-1.5 ${more ? "" : "max-md:[&>*:nth-child(n+4):not(:last-child)]:hidden"}`}>
        <button onClick={() => setOpen((v) => !v)} className={`${chip} ${open ? "border-emerald-400 bg-emerald-50 text-emerald-700" : plain}`}><Zap size={13} /> Quick replies</button>
        <button onClick={() => setNoteMode(!noteMode)} aria-pressed={noteMode} className={`${chip} ${noteMode ? "border-yellow-400 bg-yellow-100 text-yellow-800" : plain}`}><StickyNote size={13} /> Private note</button>
        <button onClick={() => assist("reply")} disabled={!!busy || !context?.hasReplied} title="Writes a reply for you to check. It is not sent." className={`${chip} ${plain}`}>{busy === "reply" ? spin : <Sparkles size={13} />} Suggest reply</button>
        {context?.hasProvider && text.trim().length > 3 && !text.startsWith("/") && (
          <label className={`${chip} ${plain} relative`}>{busy === "improve" ? spin : <WandSparkles size={13} />} Improve my text
            <select disabled={!!busy} value="" aria-label="Improve my text" onChange={(e) => improve(e.target.value as "fix")} className="absolute inset-0 cursor-pointer opacity-0"><option value="" disabled>Improve my text</option><option value="fix">Correct mistakes</option><option value="friendly">Friendlier</option><option value="short">Shorter</option></select>
          </label>
        )}
        <button onClick={() => assist("summary")} disabled={!!busy || !context} title="Short summary of this chat" className={`${chip} ${plain}`}>{busy === "summary" ? spin : <FileText size={13} />} Summary</button>
        <button onClick={onTemplate} className={`${chip} ${plain}`}><Megaphone size={13} /> Template</button>
        <button onClick={onLater} title="Send a message at a time you choose" className={`${chip} ${plain}`}><Clock3 size={13} /> Send later</button>
        <button onClick={onPayment} title="Send a Razorpay payment link" className={`${chip} ${plain}`}><IndianRupee size={13} /> Payment link</button>
        <button onClick={onQuote} title="Send prices the customer can accept" className={`${chip} ${plain}`}><ReceiptText size={13} /> Quotation</button>
        <button onClick={onForm} title="Send a form that opens inside WhatsApp" className={`${chip} ${plain}`}><ClipboardList size={13} /> Form</button>
        <button onClick={onChoices} title="Send a message with buttons to tap" className={`${chip} ${plain}`}><MousePointerClick size={13} /> Buttons</button>
        <button onClick={onLocation} title="Send a place on the map" className={`${chip} ${plain}`}><MapPin size={13} /> Location</button>
        <button onClick={onContact} title="Send a name and phone number" className={`${chip} ${plain}`}><ContactRound size={13} /> Contact card</button>
        <button onClick={() => setMore(!more)} aria-expanded={more} className={`${chip} ${plain} md:hidden`}>{more ? "Less" : "More"}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- template picker */

/** What WhatsApp takes for the photo, video or file of a template */
const FILES: Record<string, { accept: string; most: number; button: string; hint: string }> = {
  image: { accept: "image/jpeg,image/png", most: 5, button: "Choose a photo", hint: "JPG or PNG, up to 5 MB" },
  video: { accept: "video/mp4,video/3gpp", most: 16, button: "Choose a video", hint: "MP4, up to 16 MB" },
  document: { accept: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt", most: 50, button: "Choose a file", hint: "PDF, Word, Excel or PowerPoint, up to 50 MB" },
};

type Tpl = { media?: string; saved?: boolean; savedUrl?: string; name: string; language: string; category: string; body: string; header: string; footer: string; buttons: string[] };

export function TemplateModal({ phone, number, contactName, onClose, onSent }: { phone: string; number: string; contactName: string; onClose: () => void; onSent: () => void }) {
  const [list, setList] = useState<Tpl[] | null>(null);
  const [hidden, setHidden] = useState(0);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Tpl | null>(null);
  const [values, setValues] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  /** Send the photo that was saved when the template was made; only when it is ticked */
  const [useSaved, setUseSaved] = useState(false);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  const choose = (f?: File) => {
    setError("");
    const rule = picked?.media ? FILES[picked.media] : null;
    if (f && rule && f.size > rule.most * 1024 * 1024) return setError(`This file is too big. ${rule.hint}.`);
    if (f && picked?.media === "image" && !/^image\/(jpeg|png)$/.test(f.type)) return setError("WhatsApp only takes JPG and PNG photos.");
    setFile(f || null);
    if (f) setUseSaved(false);
    setFileUrl(f && picked?.media !== "document" ? URL.createObjectURL(f) : "");
  };

  useEffect(() => {
    let stop = false;
    call<Answer & { templates: Tpl[]; hidden: number }>(`/api/chat/send-template?number=${encodeURIComponent(number)}`)
      .then((r) => {
        if (stop) return;
        setList(r.templates);
        setHidden(r.hidden);
      })
      .catch((e) => !stop && setError(errorText(e)));
    return () => {
      stop = true;
    };
  }, [number]);

  const boxes = (t: Tpl) => [...new Set((t.body.match(/\{\{\s*\d+\s*\}\}/g) || []).map((m) => Number(m.replace(/\D/g, ""))))].sort((a, b) => a - b);
  const pick = (t: Tpl) => {
    setPicked(t);
    setFile(null);
    setUseSaved(false);
    setFileUrl("");
    setError("");
    setValues(boxes(t).map((_, i) => (i === 0 ? contactName : "")));
  };
  const nums = picked ? boxes(picked) : [];
  const preview = picked ? picked.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n) => values[nums.indexOf(Number(n))] || m) : "";

  const send = async () => {
    if (!picked) return;
    setSending(true);
    setError("");
    try {
      const data = { phone, number, templateName: picked.name, language: picked.language, variables: values, useSaved: useSaved && !file };
      const form = new FormData();
      form.append("data", JSON.stringify(data));
      if (file) form.append("file", file);
      await call("/api/chat/send-template", "POST", file ? form : data);
      onSent();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  };

  const shown = (list || []).filter((t) => `${t.name} ${t.body}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Send a template" onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-4">
          <div>
            <h3 className="font-bold text-gray-900">Send a template</h3>
            <p className="text-xs text-gray-500">To +{phone}. The normal template price is taken from your wallet.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          {!list && !error && <div className="flex justify-center py-10"><Loader2 className="animate-spin text-emerald-600" /></div>}
          {list && !picked && (
            <>
              <div className="relative mb-3">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" className="w-full rounded-xl border border-gray-200 py-2 pl-9 pr-3 text-sm focus:border-emerald-400 focus:outline-none" />
              </div>
              {!shown.length && <p className="py-6 text-center text-sm text-gray-400">No approved template found.</p>}
              <div className="space-y-2">
                {shown.map((t) => (
                  <button key={`${t.name}-${t.language}`} onClick={() => pick(t)} className="w-full rounded-xl border border-gray-200 p-3 text-left hover:border-emerald-300 hover:bg-emerald-50/40">
                    <span className="flex items-center gap-2 text-sm font-bold text-gray-800">{t.name}<span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">{t.category} · {t.language}</span></span>
                    <span className="mt-1 line-clamp-2 text-xs text-gray-500">{renderWhatsApp(fillTemplate(t.body, undefined, contactName))}</span>
                  </button>
                ))}
              </div>
              {hidden > 0 && <p className="mt-3 text-xs text-gray-400">{hidden} template{hidden === 1 ? " is" : "s are"} not shown because they can only be sent from a campaign.</p>}
            </>
          )}
          {picked && (
            <div className="space-y-3">
              <button onClick={() => setPicked(null)} className="text-xs font-bold text-emerald-700 hover:underline">← Choose another template</button>
              {picked.media && (
                <div className="rounded-xl border border-gray-200 p-3">
                  <p className="text-xs font-semibold text-gray-600">{({ image: "Photo", video: "Video", document: "File" } as Record<string, string>)[picked.media]}</p>
                  <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-emerald-300 bg-emerald-50/50 px-3 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-within:ring-2 focus-within:ring-emerald-500">
                    <Upload size={16} /> <span className="min-w-0 truncate">{file ? file.name : FILES[picked.media].button}</span>
                    <input type="file" accept={FILES[picked.media].accept} className="sr-only" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <p className="mt-1.5 text-xs text-gray-500">{FILES[picked.media].hint}</p>
                  {picked.saved && (
                    <label className="mt-2 flex items-start gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={useSaved} onChange={(e) => { setUseSaved(e.target.checked); if (e.target.checked) choose(); }} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
                      Use the old {picked.media === "image" ? "photo" : picked.media === "video" ? "video" : "file"} from when this template was made
                    </label>
                  )}
                </div>
              )}
              {nums.map((n, i) => (
                <label key={n} className="block text-xs font-semibold text-gray-600">
                  Box {n}
                  <input value={values[i] || ""} onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-normal text-gray-800 focus:border-emerald-400 focus:outline-none" />
                </label>
              ))}
              <div className="rounded-xl bg-[#D9FDD3] p-3 text-sm text-gray-800">
                {picked.media && !file && !useSaved ? (
                  <p className="mb-2 rounded-lg border-2 border-dashed border-emerald-700/30 px-3 py-6 text-center text-sm text-gray-600">Your {picked.media === "image" ? "photo" : picked.media === "video" ? "video" : "file"} comes here. Please choose it above.</p>
                ) : picked.media === "image" && (fileUrl || picked.savedUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the chosen photo, or the one at Meta
                  <img src={fileUrl || picked.savedUrl} alt="The photo the customer gets" className="mb-2 max-h-56 w-full rounded-lg object-contain" />
                ) : picked.media === "video" && (fileUrl || picked.savedUrl) ? (
                  <video src={fileUrl || picked.savedUrl} controls className="mb-2 max-h-56 w-full rounded-lg" />
                ) : picked.header && <p className="mb-1 font-bold">{picked.media ? `[${file?.name || `${picked.media} saved with the template`}]` : picked.header}</p>}
                <p className="whitespace-pre-wrap break-words">{renderWhatsApp(preview)}</p>
                {picked.footer && <p className="mt-1 text-xs text-gray-500">{picked.footer}</p>}
                {picked.buttons.map((b, i) => <p key={i} className="mt-1.5 border-t border-emerald-200 pt-1.5 text-center text-xs font-semibold text-sky-700">{b}</p>)}
              </div>
            </div>
          )}
        </div>

        {picked && (
          <div className="border-t border-gray-100 p-4">
            <button onClick={send} disabled={sending || nums.some((_, i) => !values[i]?.trim()) || (!!picked.media && !file && !useSaved)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:bg-gray-300">
              {sending && <Loader2 size={16} className="animate-spin" />} Send template
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
