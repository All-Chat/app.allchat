"use client";

/**
 * Message box for Telegram with a formatting toolbar (bold, italic, …), personal
 * variables ({first_name} …) and a photo / video / GIF / file attachment.
 * Formatting is written WhatsApp-style (*bold* _italic_) and turned into Telegram
 * formatting when sending.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bold, Italic, Underline, Strikethrough, Code, EyeOff, Link2, Braces, Paperclip, X, FileText, Film, ImageIcon, Smile } from "lucide-react";
import { toTelegramHtml, fillVars, toggleMarks, unlink } from "@/lib/telegram-format";
import { Spinner } from "@/components/meta/MetaUI";

export type TgAttachment = { name: string; kind: "photo" | "video" | "animation" | "document"; fileName: string; size: number; localUrl?: string };

const ACCEPT = ".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.m4v,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.zip,.mp3,.m4a,.ogg";

export const VARIABLES = [
  { key: "first_name", label: "First name", sample: "Riya" },
  { key: "last_name", label: "Last name", sample: "Sharma" },
  { key: "full_name", label: "Full name", sample: "Riya Sharma" },
  { key: "username", label: "Username", sample: "@riya" },
];
export const SAMPLE_PERSON = { firstName: "Riya", lastName: "Sharma", username: "riya" };

type ToolKey = "b" | "i" | "u" | "s" | "code" | "spoiler" | "link";
const TOOLS: { key: ToolKey; icon: typeof Bold; title: string }[] = [
  { key: "b", icon: Bold, title: "Bold (*text*) — click again to remove; works on several lines" },
  { key: "i", icon: Italic, title: "Italic (_text_)" },
  { key: "u", icon: Underline, title: "Underline (__text__)" },
  { key: "s", icon: Strikethrough, title: "Strikethrough (~text~)" },
  { key: "code", icon: Code, title: "Code / coupon (`text`)" },
  { key: "spoiler", icon: EyeOff, title: "Spoiler, hidden until tapped (||text||)" },
  { key: "link", icon: Link2, title: "Link (click again on a link to remove it)" },
];

const EMOJIS = ["🎉", "🔥", "✨", "🎁", "🛍️", "✅", "📣", "⏰", "❤️", "👉", "📍", "💬"];

export const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Telegram-formatted text, with variables filled for a sample person. Safe: text is escaped first. */
export function TgFormatted({ text, sample = true, className = "" }: { text: string; sample?: boolean; className?: string }) {
  const html = toTelegramHtml(sample ? fillVars(text, SAMPLE_PERSON) : text)
    .replace(/<tg-spoiler>/g, '<span class="rounded bg-slate-300 px-0.5 text-transparent hover:text-inherit" title="Spoiler: tap to reveal">')
    .replace(/<\/tg-spoiler>/g, "</span>")
    .replace(/<code>/g, '<code class="rounded bg-slate-100 px-1 font-mono text-[0.92em] text-rose-600">')
    .replace(/<a href=/g, '<a target="_blank" rel="noreferrer" class="text-sky-600 underline" href=');
  return <span className={`whitespace-pre-wrap break-words ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function AttachmentIcon({ kind, className = "h-4 w-4" }: { kind: string; className?: string }) {
  if (kind === "photo") return <ImageIcon className={className} />;
  if (kind === "video" || kind === "animation") return <Film className={className} />;
  return <FileText className={className} />;
}

export default function RichComposer({
  value,
  onChange,
  attachment,
  onAttachment,
  onError,
  placeholder,
  uploadUrl = "/api/telegram/media",
  minRows = 6,
  lockAttachment = false,
}: {
  value: string;
  onChange: (v: string) => void;
  attachment: TgAttachment | null;
  onAttachment: (a: TgAttachment | null) => void;
  onError: (msg: string) => void;
  placeholder?: string;
  uploadUrl?: string;
  minRows?: number;
  /** The file can't be changed (e.g. editing a message already sent). */
  lockAttachment?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<"vars" | "emoji" | null>(null);
  const [upload, setUpload] = useState<{ name: string; pct: number } | null>(null);
  const max = attachment ? 1024 : 4096;

  // Free the local preview when the file changes
  useEffect(() => {
    const url = attachment?.localUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [attachment?.localUrl]);

  // Keep the same words selected after a toolbar click, so clicking again undoes it
  const pendingSel = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const sel = pendingSel.current;
    if (!el || !sel) return;
    pendingSel.current = null;
    el.focus();
    el.setSelectionRange(sel[0], sel[1]);
  }, [value]);

  const apply = (r: { next: string; selA: number; selB: number }) => {
    const el = ref.current;
    if (r.next === value) {
      el?.focus();
      el?.setSelectionRange(r.selA, r.selB);
      return;
    }
    pendingSel.current = [r.selA, r.selB];
    onChange(r.next);
  };

  /** Add the style to the selection (every selected line), or remove it when it's already there. */
  const wrap = (left: string, right = left, placeholderText = "text") => {
    const el = ref.current;
    if (!el) return;
    apply(toggleMarks(value, el.selectionStart, el.selectionEnd, left, right, placeholderText));
  };

  const insert = (txt: string) => {
    const el = ref.current;
    const a = el?.selectionStart ?? value.length;
    const b = el?.selectionEnd ?? value.length;
    pendingSel.current = [a + txt.length, a + txt.length];
    onChange(value.slice(0, a) + txt + value.slice(b));
    setMenu(null);
  };

  const addLink = () => {
    const el = ref.current;
    // Clicking Link on a link removes it
    const off = el ? unlink(value, el.selectionStart, el.selectionEnd) : null;
    if (off) return apply(off);
    const url = window.prompt("Link address (https://…)", "https://");
    if (!url || !/^https?:\/\/\S+$/.test(url.trim())) return;
    wrap("[", `](${url.trim()})`, "link text");
  };

  const runTool = (k: ToolKey) => {
    if (k === "b") wrap("*");
    else if (k === "i") wrap("_");
    else if (k === "u") wrap("__");
    else if (k === "s") wrap("~");
    else if (k === "code") wrap("`", "`", "CODE10");
    else if (k === "spoiler") wrap("||");
    else addLink();
  };

  const pickFile = (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.upload.onprogress = (e) => e.lengthComputable && setUpload({ name: f.name, pct: Math.round((e.loaded / e.total) * 100) });
    xhr.onload = () => {
      setUpload(null);
      let r: { success?: boolean; error?: string; name?: string; kind?: TgAttachment["kind"]; fileName?: string; size?: number } = {};
      try {
        r = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 300 || !r.success || !r.name || !r.kind) return onError(r.error || "Upload failed");
      onAttachment({ name: r.name, kind: r.kind, fileName: r.fileName || f.name, size: r.size || f.size, localUrl: URL.createObjectURL(f) });
    };
    xhr.onerror = () => {
      setUpload(null);
      onError("Upload failed. Check your internet and try again.");
    };
    setUpload({ name: f.name, pct: 0 });
    xhr.send(fd);
  };


  return (
    <div className="rounded-xl border border-slate-200 bg-white focus-within:border-sky-300 focus-within:ring-4 focus-within:ring-sky-100">
      {/* Toolbar */}
      <div className="relative flex flex-wrap items-center gap-0.5 border-b border-slate-100 px-2 py-1.5">
        {TOOLS.map((t) => (
          <button key={t.key} type="button" onClick={() => runTool(t.key)} title={t.title} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
            <t.icon className="h-4 w-4" />
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <button type="button" onClick={() => setMenu(menu === "vars" ? null : "vars")} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${menu === "vars" ? "bg-sky-50 text-sky-700" : "text-slate-600 hover:bg-slate-100"}`}>
          <Braces className="h-3.5 w-3.5" /> Variables
        </button>
        <button type="button" onClick={() => setMenu(menu === "emoji" ? null : "emoji")} title="Emoji" className={`rounded-lg p-1.5 ${menu === "emoji" ? "bg-sky-50 text-sky-700" : "text-slate-500 hover:bg-slate-100"}`}>
          <Smile className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={!!upload || lockAttachment} title={lockAttachment ? "The file of a sent message can't be changed" : undefined} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">
          <Paperclip className="h-3.5 w-3.5" /> {attachment ? "Change file" : "Photo, video or file"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) pickFile(f);
            e.target.value = "";
          }}
        />

        {menu === "vars" && (
          <div className="absolute left-2 top-full z-20 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <p className="px-1 pb-1.5 text-[11px] text-slate-500">Filled in for each person. If a name is missing, “there” is used (e.g. “Hi there”).</p>
            {VARIABLES.map((v) => (
              <button key={v.key} type="button" onClick={() => insert(`{${v.key}}`)} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-sky-50">
                <span className="font-medium text-slate-700">{v.label}</span>
                <span className="font-mono text-[11px] text-slate-400">{`{${v.key}}`}</span>
              </button>
            ))}
          </div>
        )}
        {menu === "emoji" && (
          <div className="absolute left-2 top-full z-20 mt-1 flex w-64 flex-wrap gap-0.5 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            {EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => insert(e)} className="rounded-lg px-1.5 py-1 text-lg hover:bg-slate-100">
                {e}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Attachment */}
      {(upload || attachment) && (
        <div className="flex items-center gap-3 border-b border-slate-100 px-3 py-2.5">
          {upload ? (
            <>
              <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                <Spinner />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-700">{upload.name}</p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${upload.pct}%` }} />
                </div>
              </div>
            </>
          ) : attachment ? (
            <>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-500">
                {attachment.localUrl && (attachment.kind === "photo" || attachment.kind === "animation") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={attachment.localUrl} alt="" className="h-full w-full object-cover" />
                ) : attachment.localUrl && attachment.kind === "video" ? (
                  <video src={`${attachment.localUrl}#t=0.5`} muted className="h-full w-full object-cover" />
                ) : (
                  <AttachmentIcon kind={attachment.kind} className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-700">{attachment.fileName}</p>
                <p className="text-[11px] text-slate-400">
                  {attachment.kind === "photo" ? "Photo" : attachment.kind === "video" ? "Video" : attachment.kind === "animation" ? "GIF" : "File"} · {fmtSize(attachment.size)} · your text becomes its caption
                </p>
              </div>
              <button type="button" onClick={() => onAttachment(null)} disabled={lockAttachment} className="rounded-lg p-1.5 disabled:hidden text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove file">
                <X className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>
      )}

      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={minRows}
        maxLength={4096}
        placeholder={placeholder}
        className="block w-full resize-y rounded-b-xl border-0 bg-transparent px-3.5 py-3 text-sm text-slate-800 outline-none placeholder:text-slate-400"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-400">
        <span>
          <b className="font-semibold">*bold*</b> · <i>_italic_</i> · <u>__underline__</u> · <s>~strike~</s> · <code className="font-mono">`code`</code>
        </span>
        <span className={value.length > max ? "font-semibold text-rose-600" : ""}>
          {value.length.toLocaleString()}/{max.toLocaleString()}
          {attachment ? " (caption)" : ""}
        </span>
      </div>
    </div>
  );
}
