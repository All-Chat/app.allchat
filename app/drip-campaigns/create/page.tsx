/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import LegalConfirm from "@/components/legal/LegalConfirm";
import { consentToken } from "@/lib/consent-text";
/* ============================================================================
   CREATE DRIP CAMPAIGN
   Audience (include/exclude tags + typed numbers + uploaded sheet) → steps
   (template or free text, each with a wait) → start. Sending is done by the
   utility worker (lib/drip.ts).
   ============================================================================ */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import PageLoader from "@/components/ui/PageLoader";
import {
  Droplets, Plus, Trash2, Upload, FileSpreadsheet, Tag as TagIcon, Ban, ChevronDown, X, Loader2,
  Clock, MessageSquare, LayoutTemplate, Users, ArrowDown, Send, AlertCircle, Check, ArrowUp,
  ClipboardPaste, Filter, Link as LinkIcon, Image as ImageIcon, Film, FileText, Columns3, Eye, Copy, Save, Sheet, RefreshCw,
} from "lucide-react";
import { toast } from "react-toastify";

type Unit = "minutes" | "hours" | "days";
type Contact = { phone: string; name: string; fields?: Record<string, string> };
type Step = {
  id: string;
  type: "template" | "text";
  delayValue: number;
  delayUnit: Unit;
  sendTime: string;
  templateKey: string; // `${name}|${language}`
  variables: string[]; // stored values: plain text, {{name}}, {{phone}} or {{col:Column}}
  mediaMode: "link" | "upload";
  mediaUrl: string; // URL, or WhatsApp media ID when uploaded
  mediaFileName: string;
  uploading: boolean;
  text: string;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const newStep = (first: boolean): Step => ({
  id: uid(), type: "template", delayValue: first ? 0 : 1, delayUnit: first ? "minutes" : "days", sendTime: "",
  templateKey: "", variables: [], mediaMode: "link", mediaUrl: "", mediaFileName: "", uploading: false, text: "",
});
const FILE_TYPES = ".csv,.tsv,.txt,.xlsx,.xls,.xlsm,.xlsb,.ods";
const MEDIA_ACCEPT: Record<string, string> = { IMAGE: "image/jpeg,image/png", VIDEO: "video/mp4,video/3gpp", DOCUMENT: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" };

/* ---------- Multi-select tag dropdown ---------- */
function TagMultiSelect({
  label, icon, tags, selected, onChange, color, labels, placeholder = "Select tags…", noun = "tags",
}: {
  label: string; icon: React.ReactNode; tags: string[]; selected: string[]; onChange: (v: string[]) => void; color: "emerald" | "red";
  /** Optional display names when values are ids (used for segments). */
  labels?: Record<string, string>; placeholder?: string; noun?: string;
}) {
  const show = (t: string) => labels?.[t] ?? t;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const toggle = (t: string) => onChange(selected.includes(t) ? selected.filter((x) => x !== t) : [...selected, t]);
  const chip = color === "emerald" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-red-50 border-red-200 text-red-700";
  const shown = tags.filter((t) => show(t).toLowerCase().includes(q.toLowerCase()));

  return (
    <div ref={ref} className="relative">
      <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mb-2">{icon} {label}</label>
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[46px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-left flex items-center gap-2 flex-wrap hover:border-slate-300">
        {selected.length === 0 && <span className="text-sm text-slate-400">{placeholder}</span>}
        {selected.map((t) => (
          <span key={t} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-semibold ${chip}`}>
            {show(t)}
            <X size={12} className="cursor-pointer" onClick={(e) => { e.stopPropagation(); toggle(t); }} />
          </span>
        ))}
        <ChevronDown size={16} className="ml-auto text-slate-400 shrink-0" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg p-1">
          {tags.length > 6 && (
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${noun}…`}
              className="w-full px-3 py-2 mb-1 text-sm border border-slate-100 rounded-lg focus:outline-none" />
          )}
          <div className="max-h-56 overflow-y-auto">
            {shown.length === 0 && <p className="text-xs text-slate-400 p-3">No {noun} found.</p>}
            {shown.map((t) => (
              <button key={t} type="button" onClick={() => toggle(t)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-50 text-left">
                <span className={`w-4 h-4 rounded border flex items-center justify-center ${selected.includes(t) ? (color === "emerald" ? "bg-emerald-500 border-emerald-500" : "bg-red-500 border-red-500") : "border-slate-300"}`}>
                  {selected.includes(t) && <Check size={11} className="text-white" />}
                </span>
                {show(t)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Variable source picker: custom text / name / phone / sheet column ---------- */
function VariableInput({ index, value, columns, onChange, className }: {
  index: number; value: string; columns: string[]; onChange: (v: string) => void; className: string;
}) {
  const col = /^\{\{col:(.+)\}\}$/.exec(value)?.[1];
  const source = value === "{{name}}" ? "name" : value === "{{phone}}" ? "phone" : col !== undefined ? `col:${col}` : "custom";
  return (
    <div className="flex flex-col sm:flex-row gap-2">
      <span className="shrink-0 self-start sm:self-center px-2 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-600">{`{{${index + 1}}}`}</span>
      <select value={source} className={`${className} sm:w-56`}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "custom" ? "" : v === "name" ? "{{name}}" : v === "phone" ? "{{phone}}" : `{{${v}}}`);
        }}>
        <option value="custom">Custom text</option>
        <option value="name">Contact name</option>
        <option value="phone">Phone number</option>
        {columns.length > 0 && <optgroup label="Sheet columns">{columns.map((c) => <option key={c} value={`col:${c}`}>{c}</option>)}</optgroup>}
        {col !== undefined && !columns.includes(col) && <option value={`col:${col}`}>{col} (not in sheet)</option>}
      </select>
      {source === "custom" && (
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Same text for everyone" className={className} />
      )}
    </div>
  );
}

function CreateDripCampaignInner() {
  const [legalOk, setLegalOk] = useState(false);
  const { status } = useSession();
  const search = useSearchParams();
  const fromId = search.get("from");
  const editId = search.get("edit");
  // Edit mode: the campaign being edited (draft, paused or stopped)
  const [editing, setEditing] = useState<any>(null);
  const [replaceContacts, setReplaceContacts] = useState(false);
  const [removeSheet, setRemoveSheet] = useState(false);

  const [name, setName] = useState("");
  const [nameTaken, setNameTaken] = useState(false);
  const [numbers, setNumbers] = useState<{ phoneNumberId: string; name: string; isActive?: boolean }[]>([]);
  const [senderPhoneId, setSenderPhoneId] = useState("");

  const [templates, setTemplates] = useState<any[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [tags, setTags] = useState<string[]>([]);
  const [includeTags, setIncludeTags] = useState<string[]>([]);
  const [excludeTags, setExcludeTags] = useState<string[]>([]);
  const [segments, setSegments] = useState<{ _id: string; name: string; lastCount?: number | null }[]>([]);
  // Opened from the Segments page ("Start drip") → preselect that segment.
  const [includeSegments, setIncludeSegments] = useState<string[]>(() => { const seg = search.get("segment"); return seg ? [seg] : []; });
  const [excludeSegments, setExcludeSegments] = useState<string[]>([]);
  // Keep enrolling people who match the segments later (checked every 10 minutes)
  const [segmentAutoAdd, setSegmentAutoAdd] = useState(false);
  const [countryCode, setCountryCode] = useState("91");
  const [countries, setCountries] = useState<any[]>([]);
  const [optOut, setOptOut] = useState<Set<string>>(new Set());

  const tagCache = useRef<Record<string, Contact[]>>({});
  const segmentLabels = useMemo(
    () => Object.fromEntries(segments.map((s) => [s._id, s.lastCount != null ? `${s.name} (${Number(s.lastCount).toLocaleString()})` : s.name])),
    [segments],
  );
  const [tagContacts, setTagContacts] = useState<Contact[]>([]);
  const [excludedNumbers, setExcludedNumbers] = useState<Set<string>>(new Set());
  const [loadingTags, setLoadingTags] = useState(false);

  // Typed / pasted numbers
  const [rawText, setRawText] = useState("");
  const [pasted, setPasted] = useState<Contact[]>([]);

  // Uploaded sheet
  const [fileName, setFileName] = useState("");
  const [fileHeaders, setFileHeaders] = useState<string[]>([]);
  const [fileRows, setFileRows] = useState<string[][]>([]);
  const [phoneCol, setPhoneCol] = useState("");
  const [nameCol, setNameCol] = useState("");
  const [extraFields, setExtraFields] = useState<string[]>([]);

  // Google Sheet link (alternative to uploading a file)
  const [listSource, setListSource] = useState<"file" | "sheet">("file");
  const [sheetUrl, setSheetUrl] = useState("");
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetLoaded, setSheetLoaded] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [intervalValue, setIntervalValue] = useState(5);
  const [intervalUnit, setIntervalUnit] = useState<"minutes" | "hours">("minutes");

  const [steps, setSteps] = useState<Step[]>([newStep(true)]);
  const [previewStep, setPreviewStep] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Templates belong to the WhatsApp account of the number that sends
  useEffect(() => {
    if (status !== "authenticated") return;
    let stop = false;
    fetch(`/api/campaigns/templates${senderPhoneId ? `?number=${encodeURIComponent(senderPhoneId)}` : ""}`).then((r) => r.json())
      .then((d) => !stop && setTemplates(d.success ? d.templates || [] : []))
      .catch(() => {}).finally(() => !stop && setTemplatesLoading(false));
    return () => { stop = true; };
  }, [status, senderPhoneId]);

  // ---------- Load data ----------
  useEffect(() => {
    if (status === "unauthenticated") { window.location.href = "/"; return; }
    if (status !== "authenticated") return;
    fetch("/api/user/numbers").then((r) => r.json()).then((d) => {
      if (d.success && d.numbers?.length) {
        setNumbers(d.numbers);
        setSenderPhoneId((cur) => cur || (d.numbers.find((n: any) => n.isActive) || d.numbers[0]).phoneNumberId);
      }
    }).catch(() => {});
    fetch("/api/tags").then((r) => r.json()).then((d) => setTags([...new Set<string>((d.tags || []).map((t: any) => t.name))])).catch(() => {});
    fetch("/api/segments").then((r) => r.json()).then((d) => d.success && setSegments(d.segments || [])).catch(() => {});
    fetch("/api/opt-numbers").then((r) => r.json()).then((d) => {
      const s = new Set<string>();
      (d.numbers || []).forEach((n: any) => { const x = String(n.phoneNumber).replace(/\D/g, ""); if (x) { s.add(x); s.add(x.slice(-10)); } });
      setOptOut(s);
    }).catch(() => {});
    fetch("/api/settings").then((r) => r.json()).then((d) => {
      const c = d?.settings?.enabledCountries;
      if (c?.length) { setCountries(c); setCountryCode(c[0].code); }
    }).catch(() => {});
  }, [status]);

  // Duplicate (?from=<id>) copies settings and steps; Edit (?edit=<id>) loads the campaign itself
  useEffect(() => {
    const id = editId || fromId;
    if (status !== "authenticated" || !id) return;
    fetch(`/api/drip-campaigns/${id}`).then((r) => r.json()).then((d) => {
      if (!d.success) { toast.error(d.message || "Campaign not found"); return; }
      const c = d.campaign;
      if (editId) {
        if (!["draft", "paused", "stopped"].includes(c.status)) {
          toast.error("Pause the campaign before editing it");
          setTimeout(() => (window.location.href = "/drip-campaigns"), 1200);
          return;
        }
        setEditing(c);
        setName(c.name);
        if (c.sheetSource?.url) {
          setSheetUrl(c.sheetSource.url);
          setAutoSync(!!c.sheetSource.autoSync);
          setIntervalValue(c.sheetSource.intervalValue || 5);
          setIntervalUnit(c.sheetSource.intervalUnit === "hours" ? "hours" : "minutes");
          if (c.sheetSource.countryCode) setCountryCode(c.sheetSource.countryCode);
        }
      } else {
        setName(`${c.name} (copy)`);
      }
      setSenderPhoneId(c.senderPhoneId);
      if (c.segmentSource?.autoAdd && c.segmentSource.segmentIds?.length) {
        setIncludeSegments(c.segmentSource.segmentIds);
        setExcludeSegments(c.segmentSource.excludeSegmentIds || []);
        setSegmentAutoAdd(true);
      }
      // Keep the saved tags when editing: a sheet campaign keeps fetching contacts with them
      setIncludeTags(c.includeTags || []);
      setExcludeTags(c.excludeTags || []);
      setSteps(c.steps.map((s: any) => ({
        ...newStep(false), id: editId ? s.id : uid(), type: s.type, delayValue: s.delayValue, delayUnit: s.delayUnit, sendTime: s.sendTime || "",
        templateKey: s.templateName ? `${s.templateName}|${s.languageCode}` : "", variables: s.variables || [],
        mediaMode: s.mediaUrl && !s.mediaUrl.startsWith("http") ? "upload" : "link",
        mediaUrl: s.mediaUrl || "", mediaFileName: s.mediaUrl && !s.mediaUrl.startsWith("http") ? "Previously uploaded file" : "", text: s.text || "",
      })));
      if (!editId) toast.info("Copied steps and tags. Add contacts and review before starting.");
    }).catch(() => {});
  }, [status, fromId, editId]);

  // Name availability
  useEffect(() => {
    const t = setTimeout(async () => {
      if (!name.trim()) return setNameTaken(false);
      try {
        const d = await fetch("/api/drip-campaigns").then((r) => r.json());
        setNameTaken((d.campaigns || []).some((c: any) => c._id !== editId && c.name.trim().toLowerCase() === name.trim().toLowerCase()));
      } catch { /* ignore */ }
    }, 500);
    return () => clearTimeout(t);
  }, [name]);

  const normalize = (raw: any) => {
    let s = String(raw ?? "").trim();
    if (!s) return "";
    if (/e\+?\d/i.test(s) || /^\d+\.\d+$/.test(s)) { const p = parseFloat(s); if (!isNaN(p)) s = p.toFixed(0); }
    let clean = s.replace(/\D/g, "").replace(/^0+/, "");
    if (clean && clean.length <= 10 && !clean.startsWith(countryCode)) clean = countryCode + clean;
    return clean;
  };

  const fetchTag = async (tag: string) => {
    if (!tagCache.current[tag]) {
      const d = await fetch(`/api/contacts?tag=${encodeURIComponent(tag)}`).then((r) => r.json());
      tagCache.current[tag] = (d.contacts || []).map((c: any) => ({ phone: c.phone, name: c.name && c.name !== "Unknown" ? c.name : "" }));
    }
    return tagCache.current[tag];
  };

  const fetchSegment = async (id: string) => {
    const key = `segment:${id}`;
    if (!tagCache.current[key]) {
      const d = await fetch(`/api/segments/${id}/contacts`).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Couldn't load segment");
      tagCache.current[key] = (d.contacts || []).map((c: any) => ({ phone: c.phone, name: c.name && c.name !== "Unknown" ? c.name : "" }));
    }
    return tagCache.current[key];
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingTags(true);
      try {
        const [incT, incS, excT, excS] = await Promise.all([
          Promise.all(includeTags.map(fetchTag)), Promise.all(includeSegments.map(fetchSegment)),
          Promise.all(excludeTags.map(fetchTag)), Promise.all(excludeSegments.map(fetchSegment)),
        ]);
        const inc = [...incT.flat(), ...incS.flat()];
        const exc = new Set<string>();
        [...excT.flat(), ...excS.flat()].forEach((c) => { const n = normalize(c.phone); if (n) exc.add(n); });
        if (!cancelled) { setTagContacts(inc); setExcludedNumbers(exc); }
      } catch (e: any) {
        toast.error(e?.message || "Couldn't load tag contacts");
      } finally {
        if (!cancelled) setLoadingTags(false);
      }
    })();
    return () => { cancelled = true; };
  }, [includeTags, excludeTags, includeSegments, excludeSegments, countryCode]);

  // ---------- Typed numbers ----------
  const parseNumbers = () => {
    const parts = rawText.split(/[\n,;\t ]+/).map((p) => p.trim()).filter(Boolean);
    const list: Contact[] = [];
    const seen = new Set<string>();
    let bad = 0;
    for (const p of parts) {
      const n = normalize(p);
      if (!n || n.length < 11 || n.length > 15) { bad++; continue; }
      if (seen.has(n)) continue;
      seen.add(n);
      list.push({ phone: n, name: "" });
    }
    setPasted(list);
    setRawText(list.map((c) => `+${c.phone}`).join("\n"));
    if (list.length) toast.success(`Parsed ${list.length} number${list.length > 1 ? "s" : ""}${bad ? ` · ${bad} invalid skipped` : ""}`);
    else toast.error("No valid numbers found");
  };

  // ---------- Sheet upload (CSV, Excel, ODS, TSV, TXT) ----------
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", raw: false });
      const data: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
      const rows = data.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some((c) => c));
      if (!rows.length) { toast.error("File is empty"); return; }
      const hasHeader = !rows[0].some((c) => c.replace(/\D/g, "").length >= 7);
      const width = Math.max(...rows.map((r) => r.length));
      const headers = Array.from({ length: width }, (_, i) => (hasHeader && rows[0][i] ? rows[0][i] : `Column ${i + 1}`));
      const body = hasHeader ? rows.slice(1) : rows;
      if (body.length > 50000) { toast.error("Maximum 50,000 contacts per file"); return; }
      setFileName(file.name);
      setFileHeaders(headers);
      setFileRows(body);
      setPhoneCol(headers.find((h) => /phone|mobile|number|whatsapp|cell|contact/i.test(h)) || headers[0]);
      setNameCol(headers.find((h) => /name/i.test(h)) || "");
      setExtraFields([]);
      toast.success(`Loaded ${body.length.toLocaleString()} rows from ${file.name}`);
    } catch {
      toast.error("Couldn't read that file. Use CSV, Excel (.xlsx/.xls) or ODS.");
    }
  };
  const clearFile = () => { setFileName(""); setFileHeaders([]); setFileRows([]); setPhoneCol(""); setNameCol(""); setExtraFields([]); setSheetLoaded(false); };

  const fetchSheet = async () => {
    if (!sheetUrl.trim()) return toast.error("Paste the Google Sheet link");
    setSheetLoading(true);
    try {
      const d = await fetch("/api/drip-campaigns/sheet-preview", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: sheetUrl.trim() }),
      }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Couldn't read the sheet");
      setFileName("Google Sheet");
      setFileHeaders(d.headers);
      setFileRows(d.rows);
      setPhoneCol(d.headers.find((h: string) => /phone|mobile|number|whatsapp|cell|contact/i.test(h)) || d.headers[0]);
      setNameCol(d.headers.find((h: string) => /name/i.test(h)) || "");
      setExtraFields([]);
      setSheetLoaded(true);
      toast.success(`Loaded ${d.rows.length.toLocaleString()} rows from the sheet`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSheetLoading(false);
    }
  };

  // Columns that carry per-contact data (everything except the phone column)
  const dataColumns = fileHeaders.filter((h) => h !== phoneCol);

  // Sheet columns referenced by any step, plus extra fields chosen for the report
  const usedColumns = useMemo(() => {
    const s = new Set<string>(extraFields);
    for (const st of steps) {
      const vals = st.type === "text" ? [st.text] : st.variables;
      vals.forEach((v) => [...String(v || "").matchAll(/\{\{col:([^}]+)\}\}/g)].forEach((m) => s.add(m[1].trim())));
    }
    return [...s].filter((c) => fileHeaders.includes(c));
  }, [steps, extraFields, fileHeaders]);

  // ---------- Final audience ----------
  const audience = useMemo(() => {
    const pi = fileHeaders.indexOf(phoneCol);
    const ni = nameCol ? fileHeaders.indexOf(nameCol) : -1;
    const fileContacts: Contact[] = pi >= 0
      ? fileRows.map((r) => ({
          phone: r[pi], name: ni >= 0 ? r[ni] || "" : "",
          fields: Object.fromEntries(usedColumns.map((c) => [c, r[fileHeaders.indexOf(c)] || ""])),
        }))
      : [];
    const sources: [string, Contact[]][] = [["file", fileContacts], ["typed", pasted], ["tags", tagContacts]];
    const seen = new Map<string, Contact>();
    const list: Contact[] = [];
    const stats = { invalid: 0, duplicates: 0, excluded: 0, optedOut: 0, fromTags: 0, fromFile: 0, fromTyped: 0 };
    for (const [src, contacts] of sources) {
      for (const c of contacts) {
        const n = normalize(c.phone);
        if (!n) continue;
        if (n.length < 11 || n.length > 15) { stats.invalid++; continue; }
        const prev = seen.get(n);
        if (prev) {
          stats.duplicates++;
          if (!prev.name && c.name) prev.name = c.name; // keep the best name we have
          continue;
        }
        if (excludedNumbers.has(n)) { stats.excluded++; seen.set(n, { phone: n, name: "" }); continue; }
        if (optOut.has(n) || optOut.has(n.slice(-10))) { stats.optedOut++; seen.set(n, { phone: n, name: "" }); continue; }
        const entry = { phone: n, name: c.name || "", fields: c.fields };
        seen.set(n, entry);
        list.push(entry);
        if (src === "file") stats.fromFile++; else if (src === "typed") stats.fromTyped++; else stats.fromTags++;
      }
    }
    return { list, stats };
  }, [tagContacts, pasted, fileRows, phoneCol, nameCol, usedColumns, excludedNumbers, optOut, countryCode]);

  // ---------- Steps ----------
  const approved = templates.filter((t) => !t.status || t.status === "APPROVED");
  const tmplByKey = (key: string) => templates.find((t) => `${t.name}|${t.language}` === key);
  const tmplInfo = (t: any) => {
    const body = t?.components?.find((c: any) => c.type === "BODY")?.text || "";
    const header = t?.components?.find((c: any) => c.type === "HEADER");
    const footer = t?.components?.find((c: any) => c.type === "FOOTER")?.text || "";
    const buttons = t?.components?.find((c: any) => c.type === "BUTTONS")?.buttons || [];
    const varCount = t?.category === "AUTHENTICATION" ? 1 : (body.match(/\{\{\d+\}\}/g) || []).length;
    return { body, headerFormat: (header?.format || "").toUpperCase(), headerText: header?.text || "", footer, buttons, varCount };
  };
  const updateStep = (id: string, patch: Partial<Step>) => setSteps((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const moveStep = (i: number, dir: -1 | 1) => setSteps((s) => {
    const j = i + dir;
    if (j < 0 || j >= s.length) return s;
    const c = [...s];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  });

  const sample = audience.list[0] || { phone: `${countryCode}9876543210`, name: "Rahul", fields: {} };
  const fill = (v: string) => String(v || "")
    .replace(/\{\{col:([^}]+)\}\}/g, (_m, c) => sample.fields?.[c.trim()] || `[${c.trim()}]`)
    .replace(/\{\{name\}\}/g, sample.name || "Customer")
    .replace(/\{\{phone\}\}/g, sample.phone);

  const uploadMedia = async (s: Step, file: File, format: string) => {
    if (!senderPhoneId) return toast.error("Choose the WhatsApp number first");
    updateStep(s.id, { uploading: true });
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("senderPhoneId", senderPhoneId);
      fd.append("mediaType", format.toLowerCase());
      const d = await fetch("/api/drip-campaigns/upload", { method: "POST", body: fd }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Upload failed");
      updateStep(s.id, { mediaUrl: d.mediaId, mediaFileName: file.name, uploading: false });
      toast.success("Uploaded");
    } catch (e: any) {
      toast.error(e.message);
      updateStep(s.id, { uploading: false });
    }
  };

  const totalDuration = useMemo(() => {
    let mins = 0;
    for (const s of steps) mins += s.delayValue * (s.delayUnit === "minutes" ? 1 : s.delayUnit === "hours" ? 60 : 1440);
    if (mins < 60) return `${mins} min`;
    if (mins < 1440) return `${Math.round(mins / 6) / 10} hours`;
    return `${Math.round(mins / 144) / 10} days`;
  }, [steps]);
  const longestDays = steps.reduce((a, s) => a + s.delayValue * (s.delayUnit === "days" ? 1 : s.delayUnit === "hours" ? 1 / 24 : 1 / 1440), 0);

  const describeWait = (s: Step, i: number) => {
    const after = i === 0 ? "after the campaign starts" : "after the previous message";
    if (!s.delayValue) return s.delayUnit === "days" && s.sendTime ? `Same day at ${s.sendTime} (or right away if that time has passed)` : `Immediately ${after}`;
    return `${s.delayValue} ${s.delayUnit} ${after}${s.delayUnit === "days" && s.sendTime ? `, at ${s.sendTime} (India time)` : ""}`;
  };

  // ---------- Submit ----------
  const submit = async () => {
    if (!legalOk) return toast.error("Tick the three legal confirmations first");
    if (!name.trim()) return toast.error("Give the campaign a name");
    if (nameTaken) return toast.error("A drip campaign with this name already exists");
    if (!senderPhoneId) return toast.error("Choose the WhatsApp number to send from");
    const usingSheet = listSource === "sheet" && sheetLoaded;
    if (listSource === "sheet" && sheetUrl.trim() && !sheetLoaded) return toast.error("Click “Fetch sheet” to load the Google Sheet first");
    const segmentAuto = segmentAutoAdd && includeSegments.length > 0;
    if (!editing && audience.list.length === 0 && !(usingSheet && autoSync) && !segmentAuto) return toast.error("Add contacts using tags, typed numbers, a file or a Google Sheet");
    if (editing && replaceContacts && audience.list.length === 0 && !(usingSheet && autoSync) && !segmentAuto) return toast.error("Add the contacts that should replace the current list");

    const payloadSteps = [];
    for (const [i, s] of steps.entries()) {
      if (s.type === "text") {
        if (!s.text.trim()) return toast.error(`Step ${i + 1}: write the message`);
        payloadSteps.push({ id: s.id, type: "text", delayValue: s.delayValue, delayUnit: s.delayUnit, sendTime: s.sendTime, text: s.text });
        continue;
      }
      const t = tmplByKey(s.templateKey);
      if (!t) return toast.error(`Step ${i + 1}: choose a template`);
      const info = tmplInfo(t);
      const vars = Array.from({ length: info.varCount }, (_, k) => s.variables[k] || "");
      if (vars.some((v) => !v.trim())) return toast.error(`Step ${i + 1}: fill every template variable`);
      if (["IMAGE", "VIDEO", "DOCUMENT"].includes(info.headerFormat) && !s.mediaUrl.trim())
        return toast.error(`Step ${i + 1}: add the header ${info.headerFormat.toLowerCase()}`);
      if (s.uploading) return toast.error(`Step ${i + 1}: wait for the upload to finish`);
      payloadSteps.push({
        id: s.id, type: "template", delayValue: s.delayValue, delayUnit: s.delayUnit, sendTime: s.sendTime,
        templateName: t.name, templateCategory: t.category, languageCode: t.language, headerFormat: info.headerFormat,
        mediaUrl: s.mediaUrl.trim(), variables: vars, bodyText: info.body,
        buttons: info.buttons.map((b: any) => b?.text).filter(Boolean),
      });
    }

    setSaving(true);
    try {
      const payload: any = {
        legalConsent: consentToken("bulk"),
        name: name.trim(), senderPhoneId, steps: payloadSteps, includeTags, excludeTags,
        contacts: audience.list, fieldNames: usedColumns, uploadedFileName: usingSheet ? "" : fileName,
        sheetSource: usingSheet
          ? { url: sheetUrl.trim(), phoneCol, nameCol, countryCode, autoSync, intervalValue, intervalUnit }
          : null,
        segmentSource: includeSegments.length ? { segmentIds: includeSegments, excludeSegmentIds: excludeSegments, autoAdd: segmentAutoAdd } : { segmentIds: [] },
      };
      if (editing) {
        payload.replaceContacts = replaceContacts;
        payload.removeSheet = removeSheet;
        if (!usingSheet && editing.sheetSource?.url && !removeSheet) payload.sheetSettings = { autoSync, intervalValue, intervalUnit };
      }
      const res = await fetch(editing ? `/api/drip-campaigns/${editing._id}` : "/api/drip-campaigns", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.message || "Couldn't save the campaign");
      if (editing) {
        toast.success(`Changes saved${d.added ? ` · ${d.added.toLocaleString()} new contact${d.added > 1 ? "s" : ""} added` : ""}.${editing.status !== "draft" ? " Resume the campaign from the list to continue sending." : ""}`);
      } else {
        toast.success(`Draft saved with ${d.enrolled.toLocaleString()} contacts. Start it from the list when you're ready.`);
      }
      setTimeout(() => (window.location.href = "/drip-campaigns"), 900);
    } catch (e: any) {
      toast.error(e.message);
      setSaving(false);
    }
  };

  if (status === "loading") {
    return <PageLoader />;
  }

  const input = "w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 focus:bg-white transition-all";
  const card = "bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6";
  const label = "text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block";

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 p-4 sm:p-6 lg:p-10">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Header */}
          <div className="relative overflow-hidden bg-gradient-to-br from-emerald-50 to-teal-100 rounded-3xl p-6 sm:p-8 border border-emerald-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-emerald-900 flex items-center gap-3"><Droplets /> {editing ? "Edit Drip Campaign" : "Create Drip Campaign"}</h1>
                <p className="text-emerald-800/70 text-sm mt-2">{editing ? editing.name : "Send a series of WhatsApp messages to each contact, spaced out over time."}</p>
              </div>
              <div className="flex gap-2">
                <div className="bg-white/80 px-4 py-3 rounded-2xl flex items-center gap-2 font-bold text-emerald-800 shadow-sm text-sm"><Users size={16} /> {audience.list.length.toLocaleString()}</div>
                <div className="bg-white/80 px-4 py-3 rounded-2xl flex items-center gap-2 font-bold text-emerald-800 shadow-sm text-sm"><Send size={16} /> {steps.length} step{steps.length > 1 ? "s" : ""} · {totalDuration}</div>
              </div>
            </div>
          </div>

          {editing && (
            <div className={`rounded-2xl border p-4 text-sm flex gap-3 ${editing.status === "draft" ? "bg-violet-50 border-violet-200 text-violet-900" : "bg-amber-50 border-amber-200 text-amber-900"}`}>
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <div className="space-y-1">
                {editing.status === "draft" ? (
                  <p><b>Draft — nothing has been sent.</b> Change anything you like. The {editing.totalContacts.toLocaleString()} contacts already in it stay; contacts you add below are added (or tick “Replace the contact list”).</p>
                ) : (
                  <>
                    <p><b>This campaign is {editing.status}.</b> Messages already sent stay exactly as they are.</p>
                    <p>Your changes apply from each contact&apos;s <b>next pending step</b>: a contact who already got step 1 will get your edited step 2, timed from their step 1. Steps you add after a contact&apos;s position will be sent to them; steps placed before it are skipped for them. Contacts you add below start at step 1.</p>
                    <p>After saving, press <b>Resume</b> on the campaign list to continue sending.</p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 1. Details */}
          <section className={card}>
            <h2 className="font-bold text-slate-900 mb-4">1. Campaign details</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={label}>Campaign name</label>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New lead nurture" className={input} />
                {nameTaken && <p className="text-xs text-red-600 mt-1">This name is already used by another drip campaign.</p>}
              </div>
              <div>
                <label className={label}>Send from</label>
                <select value={senderPhoneId} onChange={(e) => { setTemplatesLoading(true); setSenderPhoneId(e.target.value); }} className={input}>
                  {numbers.length === 0 && <option value="">No WhatsApp number connected</option>}
                  {numbers.map((n) => <option key={n.phoneNumberId} value={n.phoneNumberId}>{n.name} ({n.phoneNumberId})</option>)}
                </select>
              </div>
            </div>
          </section>

          {/* 2. Audience */}
          <section className={card}>
            <div className="flex items-center justify-between mb-4 gap-3">
              <h2 className="font-bold text-slate-900">2. Audience</h2>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                Country code
                <select value={countryCode} onChange={(e) => setCountryCode(e.target.value)} className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold">
                  {(countries.length ? countries : [{ code: "91", name: "India" }]).map((c: any) => <option key={c.code} value={c.code}>+{c.code} {c.name || ""}</option>)}
                </select>
              </div>
            </div>

            {editing && (
              <div className="mb-4 rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700 space-y-2">
                <p><b>{editing.totalContacts.toLocaleString()}</b> contact{editing.totalContacts === 1 ? " is" : "s are"} already in this campaign and stay as they are. Anyone you add below (tags, numbers, a file or a sheet) is <b>added</b> — numbers already in the campaign are skipped.</p>
                {editing.status === "draft" && (
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input type="checkbox" checked={replaceContacts} onChange={(e) => setReplaceContacts(e.target.checked)} className="w-4 h-4 accent-red-500" />
                    Replace the contact list (remove the current contacts and use only the ones below)
                  </label>
                )}
                {editing.sheetSource?.url && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Sheet size={14} className="text-emerald-600" />
                    <span className={removeSheet ? "line-through text-slate-400" : ""}>Linked Google Sheet ({editing.sheetSource.phoneCol} column)</span>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-red-600 cursor-pointer ml-auto">
                      <input type="checkbox" checked={removeSheet} onChange={(e) => setRemoveSheet(e.target.checked)} className="accent-red-500" />
                      Unlink this sheet (stop fetching new rows)
                    </label>
                  </div>
                )}
                {editing.sheetSource?.url && !removeSheet && (
                  <p className="text-xs text-slate-500">To change the sheet&apos;s columns, open the “Google Sheet link” tab below and click “Re-fetch”. The auto-fetch settings there are saved either way.</p>
                )}
              </div>
            )}

            {/* Tags */}
            <div className="grid sm:grid-cols-2 gap-4">
              <TagMultiSelect label="Include contacts with tags" icon={<TagIcon size={12} />} tags={tags} selected={includeTags}
                onChange={(v) => { setIncludeTags(v); setExcludeTags((ex) => ex.filter((t) => !v.includes(t))); }} color="emerald" />
              <TagMultiSelect label="Exclude contacts with tags" icon={<Ban size={12} />} tags={tags.filter((t) => !includeTags.includes(t))}
                selected={excludeTags} onChange={setExcludeTags} color="red" />
            </div>

            {/* Segments */}
            <div className="grid sm:grid-cols-2 gap-4 mt-4">
              <TagMultiSelect label="Load contacts from segments" icon={<Filter size={12} />} noun="segments" placeholder="Select segments…"
                tags={segments.map((s) => s._id)} labels={segmentLabels} selected={includeSegments}
                onChange={(v) => { setIncludeSegments(v); setExcludeSegments((ex) => ex.filter((t) => !v.includes(t))); }} color="emerald" />
              <TagMultiSelect label="Exclude contacts in segments" icon={<Ban size={12} />} noun="segments" placeholder="Select segments…"
                tags={segments.map((s) => s._id).filter((id) => !includeSegments.includes(id))} labels={segmentLabels}
                selected={excludeSegments} onChange={setExcludeSegments} color="red" />
            </div>
            {includeSegments.length > 0 && (
              <label className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={segmentAutoAdd} onChange={(e) => setSegmentAutoAdd(e.target.checked)} className="mt-0.5" />
                <span>
                  <span className="font-semibold">Auto-add new people from these segments</span>
                  <span className="block text-xs text-slate-500">While the campaign runs, anyone who starts matching the segment is added every 10 minutes and starts at step 1. People already in the campaign are never added twice.</span>
                </span>
              </label>
            )}
            {segments.length === 0 && (
              <p className="text-xs text-slate-400 mt-2">No segments yet. <a href="/segments" target="_blank" className="text-emerald-600 font-semibold hover:underline">Create one</a> to load contacts by conditions.</p>
            )}

            {/* Typed numbers */}
            <div className="mt-5">
              <label className={label}>Enter numbers</label>
              <textarea value={rawText} onChange={(e) => setRawText(e.target.value)} rows={4}
                placeholder={"One per line, or separated by commas\n9876543210\n9123456789"} className={`${input} font-mono`} />
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <button type="button" onClick={parseNumbers} disabled={!rawText.trim()}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-40">
                  <ClipboardPaste size={14} /> Parse numbers
                </button>
                {pasted.length > 0 && (
                  <>
                    <span className="text-xs font-semibold text-emerald-700">{pasted.length.toLocaleString()} numbers ready (+{countryCode} added where missing)</span>
                    <button type="button" onClick={() => { setPasted([]); setRawText(""); }} className="text-xs text-slate-500 underline">Clear</button>
                  </>
                )}
              </div>
            </div>

            {/* Sheet */}
            <div className="mt-5">
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <label className={`${label} !mb-0`}>Contact list</label>
                <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                  {([["file", "Upload file", <Upload key="u" size={12} />], ["sheet", "Google Sheet link", <Sheet key="s" size={12} />]] as const).map(([v, l, icon]) => (
                    <button key={v} type="button" onClick={() => { if (listSource !== v) { clearFile(); setListSource(v); } }}
                      className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1 ${listSource === v ? "bg-white shadow-sm text-emerald-700" : "text-slate-500"}`}>
                      {icon} {l}
                    </button>
                  ))}
                </div>
              </div>

              {listSource === "sheet" && (
                <div className="space-y-3 mb-3">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input value={sheetUrl} onChange={(e) => { setSheetUrl(e.target.value); if (sheetLoaded) clearFile(); }}
                      placeholder="https://docs.google.com/spreadsheets/d/…" className={input} />
                    <button type="button" onClick={fetchSheet} disabled={sheetLoading || !sheetUrl.trim()}
                      className="px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40 whitespace-nowrap">
                      {sheetLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {sheetLoaded ? "Re-fetch" : "Fetch sheet"}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    In Google Sheets: <b>Share → General access → “Anyone with the link” (Viewer)</b>. The first row must be the column names. To use a specific tab, copy the link while that tab is open.
                  </p>
                  <div className="border border-sky-100 bg-sky-50/60 rounded-xl p-3 space-y-2">
                    <label className="flex items-center gap-2 text-sm font-semibold text-sky-900 cursor-pointer">
                      <input type="checkbox" checked={autoSync} onChange={(e) => setAutoSync(e.target.checked)} className="w-4 h-4 accent-emerald-600" />
                      Keep adding new rows automatically
                    </label>
                    {autoSync && (
                      <div className="flex flex-wrap items-center gap-2 text-sm text-sky-900 pl-6">
                        {includeTags.length ? "Fetch the sheet and the tagged contacts every" : "Fetch the sheet every"}
                        <input type="number" min={1} value={intervalValue} onChange={(e) => setIntervalValue(Math.max(1, Number(e.target.value) || 1))}
                          className="w-20 px-2 py-1 border border-sky-200 rounded-lg bg-white" />
                        <select value={intervalUnit} onChange={(e) => setIntervalUnit(e.target.value as "minutes" | "hours")} className="px-2 py-1 border border-sky-200 rounded-lg bg-white">
                          <option value="minutes">minutes</option>
                          <option value="hours">hours</option>
                        </select>
                      </div>
                    )}
                    <p className="text-[11px] text-sky-800/70 pl-6">
                      {autoSync
                        ? `Every new number added to the sheet${includeTags.length ? ", and every contact newly given one of the “Include” tags above," : ""} joins the campaign and gets step 1 right away (after step 1's wait); its later steps are timed from its own step 1 — not from when the campaign started.${includeTags.length ? "" : " Tip: pick “Include” tags above to also add tagged contacts on every fetch."}`
                        : "Only the rows in the sheet now are added. You can still click “Fetch now” on the campaign list later."}
                    </p>
                  </div>
                </div>
              )}

              {listSource === "file" && !fileName ? (
                <label className="flex flex-col items-center justify-center gap-1 w-full h-28 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 hover:bg-emerald-50/40 hover:border-emerald-300 cursor-pointer text-sm text-slate-500">
                  <span className="flex items-center gap-2 font-medium"><Upload size={18} /> Click to upload</span>
                  <span className="text-xs text-slate-400">CSV, Excel (.xlsx, .xls, .xlsm, .xlsb), ODS, TSV or TXT · up to 50,000 rows</span>
                  <input type="file" accept={FILE_TYPES} className="hidden" onChange={handleFile} />
                </label>
              ) : fileName ? (
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                    {listSource === "sheet" ? <Sheet size={16} className="text-emerald-600" /> : <FileSpreadsheet size={16} className="text-emerald-600" />} {fileName}
                    <span className="text-xs font-normal text-slate-400">({fileRows.length.toLocaleString()} rows · {fileHeaders.length} columns)</span>
                    <button onClick={clearFile} className="ml-auto text-slate-400 hover:text-red-600" title="Remove file"><X size={16} /></button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 uppercase">Phone column</span>
                      <select value={phoneCol} onChange={(e) => setPhoneCol(e.target.value)} className={input}>
                        {fileHeaders.map((h) => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 uppercase">Name column</span>
                      <select value={nameCol} onChange={(e) => setNameCol(e.target.value)} className={input}>
                        <option value="">(none)</option>
                        {dataColumns.map((h) => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-2 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-emerald-800 uppercase tracking-widest flex items-center gap-1.5"><Columns3 size={12} /> Additional Fields (Optional)</span>
                      <button type="button" onClick={() => setExtraFields((x) => [...x, ""])}
                        disabled={extraFields.length >= dataColumns.filter((h) => h !== nameCol).length}
                        className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center gap-1.5 font-bold bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg disabled:opacity-40">
                        <Plus size={12} /> Add Field
                      </button>
                    </div>
                    {extraFields.length === 0 && (
                      <p className="text-[11px] text-slate-400 italic">
                        Click “Add Field” to bring more columns from your {listSource === "sheet" ? "Google Sheet" : "file"} (e.g. Email, City, Model). They are saved with each contact and appear in the drip report, Excel and Google Sheet exports{listSource === "sheet" ? " — also for rows added to the sheet later" : ""}.
                      </p>
                    )}
                    {extraFields.map((field, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <select value={field} onChange={(e) => setExtraFields((x) => x.map((f, k) => (k === i ? e.target.value : f)))}
                          className="flex-1 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500">
                          <option value="">-- Select Additional Column {i + 1} --</option>
                          {dataColumns
                            .filter((h) => h !== nameCol && (h === field || !extraFields.includes(h)))
                            .map((h) => <option key={h} value={h}>📋 {h}</option>)}
                        </select>
                        <button type="button" onClick={() => setExtraFields((x) => x.filter((_, k) => k !== i))}
                          className="p-2.5 bg-red-50 text-red-500 hover:bg-red-100 rounded-xl" title="Remove field">
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                    <p className="text-[11px] text-slate-400">Template variables in the message steps below can also use any column.</p>
                  </div>
                  {fileRows.length > 0 && (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                      <table className="text-xs min-w-full">
                        <thead><tr>{fileHeaders.map((h) => <th key={h} className={`px-3 py-1.5 text-left whitespace-nowrap ${h === phoneCol ? "text-emerald-700" : "text-slate-500"}`}>{h}</th>)}</tr></thead>
                        <tbody>
                          {fileRows.slice(0, 3).map((r, i) => (
                            <tr key={i} className="border-t border-slate-100">{fileHeaders.map((h, j) => <td key={h} className="px-3 py-1.5 whitespace-nowrap text-slate-700">{r[j]}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Summary */}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {[
                ["Will receive", audience.list.length, "text-emerald-700 bg-emerald-50 border-emerald-200"],
                ["Duplicates removed", audience.stats.duplicates, "text-slate-600 bg-slate-50 border-slate-200"],
                ["Excluded by tag", audience.stats.excluded, "text-red-600 bg-red-50 border-red-200"],
                ["Opted out", audience.stats.optedOut, "text-amber-700 bg-amber-50 border-amber-200"],
                ["Invalid", audience.stats.invalid, "text-slate-600 bg-slate-50 border-slate-200"],
              ].map(([l, value, cls]) => (
                <div key={l as string} className={`rounded-xl border p-3 ${cls}`}>
                  <div className="text-lg font-extrabold">{(value as number).toLocaleString()}</div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide">{l}</div>
                </div>
              ))}
            </div>
            {audience.list.length > 0 && (
              <p className="text-xs text-slate-500 mt-2">
                From tags/segments: {audience.stats.fromTags.toLocaleString()} · typed: {audience.stats.fromTyped.toLocaleString()} · {listSource === "sheet" ? "Google Sheet" : "file"}: {audience.stats.fromFile.toLocaleString()}
              </p>
            )}
            {loadingTags && <p className="text-xs text-slate-400 mt-2 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Loading tag/segment contacts…</p>}
          </section>

          {/* 3. Steps */}
          <section className={card}>
            <h2 className="font-bold text-slate-900 mb-1">3. Messages</h2>
            <p className="text-xs text-slate-500 mb-5">
              Templates are always delivered. Free text is only delivered if the contact messaged you in the last 24 hours; otherwise that step is skipped and the next one continues.
              In free text you can write <code className="bg-slate-100 px-1 rounded">{"{{name}}"}</code>, <code className="bg-slate-100 px-1 rounded">{"{{phone}}"}</code> or <code className="bg-slate-100 px-1 rounded">{"{{col:Column}}"}</code>.
            </p>

            <div className="space-y-2">
              {steps.map((s, i) => {
                const t = tmplByKey(s.templateKey);
                const info = tmplInfo(t);
                const needsMedia = ["IMAGE", "VIDEO", "DOCUMENT"].includes(info.headerFormat);
                let previewBody = info.body;
                Array.from({ length: info.varCount }).forEach((_, k) => { previewBody = previewBody.replace(`{{${k + 1}}}`, fill(s.variables[k] || `{{${k + 1}}}`)); });
                return (
                  <div key={s.id}>
                    {/* Wait */}
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 rounded-xl bg-sky-50 border border-sky-100 text-sm text-sky-900">
                      <Clock size={15} className="text-sky-600" />
                      <span className="font-semibold">Wait</span>
                      <input type="number" min={0} value={s.delayValue}
                        onChange={(e) => updateStep(s.id, { delayValue: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-20 px-2 py-1 border border-sky-200 rounded-lg bg-white" />
                      <select value={s.delayUnit} onChange={(e) => updateStep(s.id, { delayUnit: e.target.value as Unit, sendTime: e.target.value === "days" ? s.sendTime : "" })}
                        className="px-2 py-1 border border-sky-200 rounded-lg bg-white">
                        <option value="minutes">minutes</option>
                        <option value="hours">hours</option>
                        <option value="days">days</option>
                      </select>
                      {s.delayUnit === "days" && (
                        <>
                          <span>at</span>
                          <input type="time" value={s.sendTime} onChange={(e) => updateStep(s.id, { sendTime: e.target.value })}
                            className="px-2 py-1 border border-sky-200 rounded-lg bg-white" />
                          {s.sendTime && <button onClick={() => updateStep(s.id, { sendTime: "" })} className="text-xs text-sky-600 underline">any time</button>}
                        </>
                      )}
                      <span className="text-xs text-sky-700/70 w-full sm:w-auto sm:ml-auto">{describeWait(s, i)}</span>
                    </div>

                    <div className="flex justify-center py-1 text-slate-300"><ArrowDown size={16} /></div>

                    {/* Message */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="w-7 h-7 rounded-full bg-emerald-500 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
                        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                          <button type="button" onClick={() => updateStep(s.id, { type: "template" })}
                            className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1 ${s.type === "template" ? "bg-white shadow-sm text-emerald-700" : "text-slate-500"}`}>
                            <LayoutTemplate size={12} /> Template
                          </button>
                          <button type="button" onClick={() => updateStep(s.id, { type: "text" })}
                            className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1 ${s.type === "text" ? "bg-white shadow-sm text-emerald-700" : "text-slate-500"}`}>
                            <MessageSquare size={12} /> Free text
                          </button>
                        </div>
                        <div className="ml-auto flex items-center gap-1">
                          <button onClick={() => setPreviewStep(previewStep === s.id ? null : s.id)} className={`p-1.5 rounded-lg hover:bg-slate-100 ${previewStep === s.id ? "text-emerald-600" : "text-slate-400"}`} title="Preview"><Eye size={14} /></button>
                          <button onClick={() => setSteps((x) => { const c = [...x]; c.splice(i + 1, 0, { ...s, id: uid(), uploading: false }); return c; })}
                            disabled={steps.length >= 20} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30" title="Duplicate step"><Copy size={14} /></button>
                          <button onClick={() => moveStep(i, -1)} disabled={i === 0} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30" title="Move up"><ArrowUp size={14} /></button>
                          <button onClick={() => moveStep(i, 1)} disabled={i === steps.length - 1} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30" title="Move down"><ArrowDown size={14} /></button>
                          <button onClick={() => setSteps((x) => x.filter((y) => y.id !== s.id))} disabled={steps.length === 1}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30" title="Remove step"><Trash2 size={14} /></button>
                        </div>
                      </div>

                      {s.type === "template" ? (
                        <>
                          <select value={s.templateKey}
                            onChange={(e) => {
                              const n = tmplInfo(tmplByKey(e.target.value)).varCount;
                              updateStep(s.id, { templateKey: e.target.value, variables: Array(n).fill(""), mediaUrl: "", mediaFileName: "" });
                            }}
                            className={input}>
                            <option value="">{templatesLoading ? "Loading templates…" : approved.length ? "Choose an approved template…" : "No approved templates found"}</option>
                            {approved.map((tp) => (
                              <option key={`${tp.name}|${tp.language}`} value={`${tp.name}|${tp.language}`}>{tp.name} ({tp.language}) · {tp.category}</option>
                            ))}
                          </select>

                          {t && needsMedia && (
                            <div className="space-y-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1">
                                  {info.headerFormat === "IMAGE" ? <ImageIcon size={12} /> : info.headerFormat === "VIDEO" ? <Film size={12} /> : <FileText size={12} />}
                                  Header {info.headerFormat.toLowerCase()}
                                </span>
                                <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg ml-auto">
                                  {(["link", "upload"] as const).map((m) => (
                                    <button key={m} type="button" onClick={() => updateStep(s.id, { mediaMode: m, mediaUrl: "", mediaFileName: "" })}
                                      className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1 ${s.mediaMode === m ? "bg-white shadow-sm text-emerald-700" : "text-slate-500"}`}>
                                      {m === "link" ? <><LinkIcon size={11} /> Link</> : <><Upload size={11} /> Upload</>}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              {s.mediaMode === "link" ? (
                                <input value={s.mediaUrl} onChange={(e) => updateStep(s.id, { mediaUrl: e.target.value })}
                                  placeholder={`Public ${info.headerFormat.toLowerCase()} URL (https://…)`} className={input} />
                              ) : s.uploading ? (
                                <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-500"><Loader2 size={14} className="animate-spin" /> Uploading…</div>
                              ) : s.mediaUrl ? (
                                <div className="flex items-center gap-2 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
                                  <Check size={14} /> {s.mediaFileName || "Uploaded"}
                                  <button onClick={() => updateStep(s.id, { mediaUrl: "", mediaFileName: "" })} className="ml-auto text-emerald-700 hover:text-red-600"><X size={14} /></button>
                                </div>
                              ) : (
                                <label className="flex items-center justify-center gap-2 w-full h-16 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 hover:bg-emerald-50/40 hover:border-emerald-300 cursor-pointer text-sm text-slate-500">
                                  <Upload size={16} /> Choose {info.headerFormat.toLowerCase()} file
                                  <input type="file" accept={MEDIA_ACCEPT[info.headerFormat]} className="hidden"
                                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadMedia(s, f, info.headerFormat); }} />
                                </label>
                              )}
                              {s.mediaMode === "upload" && longestDays > 25 && (
                                <p className="text-[11px] text-amber-700 flex items-center gap-1"><AlertCircle size={11} /> WhatsApp keeps uploaded files for about 30 days. This campaign runs longer, so use a link instead.</p>
                              )}
                            </div>
                          )}

                          {t && info.varCount > 0 && (
                            <div className="space-y-2">
                              <span className="text-xs font-bold text-slate-500 uppercase">Variables</span>
                              {Array.from({ length: info.varCount }).map((_, vi) => (
                                <VariableInput key={vi} index={vi} value={s.variables[vi] || ""} columns={dataColumns} className={input}
                                  onChange={(v) => { const vars = [...s.variables]; vars[vi] = v; updateStep(s.id, { variables: vars }); }} />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <textarea value={s.text} onChange={(e) => updateStep(s.id, { text: e.target.value })} rows={4}
                            placeholder="Hi {{name}}, just checking in…" className={input} />
                          {dataColumns.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 items-center">
                              <span className="text-[11px] text-slate-400">Insert:</span>
                              {["name", "phone", ...dataColumns.map((c) => `col:${c}`)].map((tok) => (
                                <button key={tok} type="button" onClick={() => updateStep(s.id, { text: `${s.text}{{${tok}}}` })}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">{tok.replace(/^col:/, "")}</button>
                              ))}
                            </div>
                          )}
                        </>
                      )}

                      {/* Preview */}
                      {previewStep === s.id && (
                        <div className="bg-[#efeae2] rounded-xl p-4">
                          <p className="text-[11px] text-slate-500 mb-2">Preview for {sample.name || "a contact"} (+{sample.phone})</p>
                          <div className="max-w-sm bg-white rounded-xl rounded-tl-none shadow-sm p-3 text-sm text-slate-800 space-y-2">
                            {s.type === "template" && t ? (
                              <>
                                {needsMedia && <div className="h-28 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 text-xs">{s.mediaFileName || (s.mediaUrl ? "Media from link" : `${info.headerFormat.toLowerCase()} header`)}</div>}
                                {info.headerFormat === "TEXT" && info.headerText && <p className="font-bold">{info.headerText}</p>}
                                <p className="whitespace-pre-wrap">{previewBody}</p>
                                {info.footer && <p className="text-xs text-slate-400">{info.footer}</p>}
                                {info.buttons.length > 0 && (
                                  <div className="border-t border-slate-100 pt-2 space-y-1">
                                    {info.buttons.map((b: any, k: number) => <p key={k} className="text-center text-sky-600 text-sm font-medium">{b.text}</p>)}
                                  </div>
                                )}
                              </>
                            ) : s.type === "text" ? <p className="whitespace-pre-wrap">{fill(s.text) || "…"}</p> : <p className="text-slate-400">Choose a template</p>}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button onClick={() => setSteps((s) => [...s, newStep(false)])} disabled={steps.length >= 20}
              className="mt-4 w-full py-3 border-2 border-dashed border-emerald-200 rounded-xl text-sm font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center justify-center gap-2 disabled:opacity-50">
              <Plus size={16} /> Add step {steps.length >= 20 && "(max 20)"}
            </button>
          </section>

          {/* Legal confirmations */}
          <LegalConfirm kind="bulk" onChange={setLegalOk} className="mb-4" />

          {/* Submit */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-10">
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <AlertCircle size={14} />
              {editing
                ? editing.status === "draft" ? "Still a draft after saving — start it from the Drip Campaign List." : "Nothing is sent until you press Resume on the Drip Campaign List."
                : "Nothing is sent yet: the campaign is saved as a draft. Start it (now or at a set time) from the Drip Campaign List."}
            </p>
            <button onClick={submit} disabled={saving || !legalOk}
              className="px-6 py-3 rounded-xl bg-emerald-500 text-white font-semibold hover:bg-emerald-600 flex items-center justify-center gap-2 disabled:opacity-60">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {editing ? "Save changes" : "Save as draft"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function CreateDripCampaign() {
  return (
    <Suspense fallback={<PageLoader />}>
      <CreateDripCampaignInner />
    </Suspense>
  );
}
