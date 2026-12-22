/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { mediaSrc } from "@/components/meta/mediaSrc";
import { useEffect, useState } from "react";
import { Trash2, Upload, AlertTriangle } from "lucide-react";
import { input, Spinner } from "./MetaUI";

export type LeadTemplate = {
  name?: string;
  language?: string;
  category?: string;
  headerType?: string;
  params?: string[];
  headerParams?: string[];
  buttonParams?: { index: number; value: string }[];
  media?: { url?: string; filename?: string } | null;
};

/** Placeholders a lead can fill, with example values for the preview. */
export const LEAD_VARS: [string, string, string][] = [
  ["{name}", "Full name", "Riya Sharma"],
  ["{first_name}", "First name", "Riya"],
  ["{phone}", "Phone", "919876543210"],
  ["{email}", "Email", "riya@example.com"],
  ["{form}", "Form name", "Diwali offer form"],
  ["{campaign}", "Campaign", "Diwali leads"],
  ["{ad}", "Ad name", "Kurta carousel"],
  ["{page}", "Facebook Page", "Your Page"],
];
const EXAMPLES = Object.fromEntries(LEAD_VARS.map(([k, , e]) => [k, e]));

function analyze(t: any) {
  const comps: any[] = t?.components || [];
  const header = comps.find((c) => c.type === "HEADER");
  const body = comps.find((c) => c.type === "BODY");
  const buttons: any[] = comps.find((c) => c.type === "BUTTONS")?.buttons || [];
  const countVars = (text: string) => new Set((String(text || "").match(/\{\{\s*\d+\s*\}\}/g) || []).map((m) => m.replace(/\D/g, ""))).size;
  const headerType = header ? String(header.format || "TEXT").toUpperCase() : "";
  return {
    headerType,
    headerText: header?.text || "",
    headerVars: header && headerType === "TEXT" ? countVars(header.text) : 0,
    bodyText: body?.text || "",
    bodyVars: countVars(body?.text),
    urlButtons: buttons.map((b, index) => ({ index, text: b.text, url: b.url || "", type: b.type })).filter((b) => b.type === "URL" && /\{\{\s*1\s*\}\}/.test(b.url)),
  };
}

const fillExample = (text: string, values: string[]) =>
  String(text || "").replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => {
    const v = values[Number(n) - 1] || "";
    return v ? v.replace(/\{\w+\}/g, (k) => EXAMPLES[k] || k) : `{{${n}}}`;
  });

export default function LeadTemplateEditor({ value, onChange, disabled }: { value: LeadTemplate | null; onChange: (v: LeadTemplate | null) => void; disabled?: boolean }) {
  const [templates, setTemplates] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const v: LeadTemplate = value || {};

  useEffect(() => {
    fetch("/api/templates/list", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success === false) setError(d.message || "Could not load templates");
        setTemplates((d.templates || []).filter((t: any) => String(t.status).toUpperCase() === "APPROVED"));
      })
      .catch(() => {
        setError("Could not load templates");
        setTemplates([]);
      });
  }, []);

  const tpl = (templates || []).find((t) => t.name === v.name && t.language === v.language);
  const info = tpl ? analyze(tpl) : null;
  const isMedia = ["IMAGE", "VIDEO", "DOCUMENT"].includes(info?.headerType || v.headerType || "");

  const pick = (key: string) => {
    if (!key) return onChange(null);
    const [name, language] = key.split("|");
    const t = (templates || []).find((x) => x.name === name && x.language === language);
    const a = analyze(t);
    const defaults = ["{first_name}", "{form}", "{campaign}"];
    onChange({
      name,
      language,
      category: String(t?.category || "").toUpperCase(),
      headerType: a.headerType,
      headerParams: a.headerVars ? ["{first_name}"] : [],
      params: Array.from({ length: a.bodyVars }, (_, i) => defaults[i] || ""),
      buttonParams: a.urlButtons.map((b) => ({ index: b.index, value: "" })),
      media: null,
    });
  };

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/meta/media", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed");
      onChange({ ...v, media: { url: d.url, filename: file.name } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  };

  if (templates === null) return <Spinner className="h-4 w-4 text-emerald-600" />;

  return (
    <div className="space-y-3">
      <select className={input} disabled={disabled} value={v.name ? `${v.name}|${v.language}` : ""} onChange={(e) => pick(e.target.value)}>
        <option value="">Choose an approved WhatsApp template…</option>
        {v.name && !tpl && <option value={`${v.name}|${v.language}`}>{`${v.name} (${v.language})`}</option>}
        {templates.map((t) => (
          <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
            {t.name} ({t.language}) · {t.category}
          </option>
        ))}
      </select>
      {error && (
        <p className="flex items-center gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5" /> {error}
        </p>
      )}
      {templates.length === 0 && !error && <p className="text-xs text-slate-500">No approved templates yet. Create one in Messaging → Create Templates and wait for Meta to approve it.</p>}

      {v.name && (
        <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
          {isMedia && (
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-600">
                Header {(info?.headerType || v.headerType || "").toLowerCase()} <span className="font-normal text-rose-500">(required by this template)</span>
              </p>
              {v.media?.url ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
                  {(info?.headerType || v.headerType) === "IMAGE" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaSrc(v.media.url)} alt="" className="h-12 w-12 rounded-lg object-cover" />
                  ) : (
                    <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100">📎</span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{v.media.filename || v.media.url}</span>
                  {!disabled && (
                    <button onClick={() => onChange({ ...v, media: null })} className="text-slate-400 hover:text-rose-600" aria-label="Remove">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {(info?.headerType || v.headerType) !== "DOCUMENT" && (
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
                      {uploading ? <Spinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />} Upload
                      <input type="file" className="hidden" accept="image/jpeg,image/png,video/mp4" disabled={disabled || uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                    </label>
                  )}
                  <input
                    className={`${input} flex-1 py-2 text-xs`}
                    disabled={disabled}
                    placeholder="…or paste a public https:// link"
                    onBlur={(e) => /^https:\/\//.test(e.target.value) && onChange({ ...v, media: { url: e.target.value.trim(), filename: "" } })}
                  />
                </div>
              )}
            </div>
          )}

          {(info?.headerVars || 0) > 0 && (
            <Field label="Header variable {{1}}">
              <input className={input} disabled={disabled} value={(v.headerParams || [])[0] ?? ""} onChange={(e) => onChange({ ...v, headerParams: [e.target.value] })} />
            </Field>
          )}

          {(info?.bodyVars || (v.params || []).length) > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: info?.bodyVars || (v.params || []).length }, (_, i) => (
                <Field key={i} label={`Body variable {{${i + 1}}}`}>
                  <input
                    className={input}
                    disabled={disabled}
                    value={(v.params || [])[i] ?? ""}
                    placeholder="{first_name}"
                    onChange={(e) => {
                      const params = [...(v.params || [])];
                      params[i] = e.target.value;
                      onChange({ ...v, params });
                    }}
                  />
                </Field>
              ))}
            </div>
          )}

          {(info?.urlButtons || []).map((b) => (
            <Field key={b.index} label={`Button "${b.text}" link ending`}>
              <input
                className={input}
                disabled={disabled}
                value={(v.buttonParams || []).find((x) => x.index === b.index)?.value || ""}
                placeholder="e.g. {phone}"
                onChange={(e) => {
                  const rest = (v.buttonParams || []).filter((x) => x.index !== b.index);
                  onChange({ ...v, buttonParams: [...rest, { index: b.index, value: e.target.value }].sort((x, y) => x.index - y.index) });
                }}
              />
            </Field>
          ))}

          <div className="flex flex-wrap gap-1">
            {LEAD_VARS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                title={`Copy ${k}`}
                onClick={() => navigator.clipboard.writeText(k)}
                className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] text-emerald-700 ring-1 ring-slate-200 hover:bg-emerald-50"
              >
                {k} <span className="font-sans text-slate-400">{label}</span>
              </button>
            ))}
            <span className="text-[11px] text-slate-400">· any form field too, e.g. {"{city}"}</span>
          </div>

          {info?.bodyText && (
            <div className="rounded-xl bg-[#e5ddd5] p-2.5">
              <div className="max-w-[90%] rounded-lg rounded-tl-none bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 shadow-sm">
                {isMedia && <p className="mb-1.5 rounded bg-slate-100 py-3 text-center text-[11px] text-slate-500">{v.media?.url ? "📎 media" : "⚠️ add the header media above"}</p>}
                {info.headerType === "TEXT" && info.headerText && <p className="mb-1 font-bold">{fillExample(info.headerText, v.headerParams || [])}</p>}
                <p className="whitespace-pre-line">{fillExample(info.bodyText, v.params || [])}</p>
              </div>
              <p className="mt-1 text-center text-[10px] text-slate-500">Preview with example lead values</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-slate-600">{label}</p>
      {children}
    </div>
  );
}
