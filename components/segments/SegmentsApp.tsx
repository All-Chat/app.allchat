/* eslint-disable react-hooks/immutability */
/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MessageContactButton from "@/components/MessageContactButton";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import * as XLSX from "xlsx";
import {
  Filter, Plus, Trash2, Pencil, Copy, Download, Loader2, X, Users, ChevronDown, Search,
  Layers, Ban, Save, ArrowLeft, Megaphone, Droplets, RefreshCw, Eye, Upload, FileSpreadsheet, ClipboardPaste,
} from "lucide-react";
import {
  SEGMENT_FIELDS, SEGMENT_FIELD_MAP, STATIC_OPTIONS, conditionReady, emptyDefinition,
  type SegmentCondition, type SegmentDefinition, type SegmentGroup,
} from "@/lib/segment-fields";

type Opt = { value: string; label: string; count?: number | null };
interface Options {
  campaigns: Opt[]; drips: Opt[]; leadTypes: Opt[]; forms: Opt[]; segments: Opt[]; tags: string[];
}
const EMPTY_OPTIONS: Options = { campaigns: [], drips: [], leadTypes: [], forms: [], segments: [], tags: [] };

const input = "w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 transition-all";
const label = "text-[11px] font-extrabold text-slate-700 uppercase tracking-widest";
const FIELD_GROUPS = [...new Set(SEGMENT_FIELDS.map((f) => f.group))];

/* ---------- multi-select with search ---------- */
function MultiSelect({ options, value, onChange, placeholder, color = "indigo" }: {
  options: Opt[]; value: string[]; onChange: (v: string[]) => void; placeholder: string; color?: "indigo" | "rose" | "emerald";
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const chip = { indigo: "bg-indigo-100 text-indigo-800", rose: "bg-rose-100 text-rose-800", emerald: "bg-emerald-100 text-emerald-800" }[color];
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label || v;
  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <button type="button" onClick={() => setOpen(!open)} className={`${input} flex items-center justify-between text-left min-h-[42px]`}>
        <span className="flex flex-wrap gap-1 min-w-0">
          {value.length === 0 && <span className="text-slate-400">{placeholder}</span>}
          {value.map((v) => (
            <span key={v} className={`px-2 py-0.5 rounded-md text-xs font-semibold flex items-center gap-1 ${chip}`}>
              <span className="truncate max-w-[160px]">{labelOf(v)}</span>
              <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x !== v)); }} className="hover:opacity-70"><X size={10} /></span>
            </span>
          ))}
        </span>
        <ChevronDown size={14} className="text-slate-400 shrink-0 ml-2" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[220px] bg-white border border-slate-200 rounded-xl shadow-lg">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2">
            <Search size={13} className="text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="w-full text-sm outline-none" />
          </div>
          <div className="max-h-56 overflow-y-auto">
            {shown.length === 0 && <p className="px-3 py-2 text-xs text-slate-400 italic">Nothing to pick</p>}
            {shown.map((o) => (
              <label key={o.value} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" className="accent-indigo-600" checked={value.includes(o.value)}
                  onChange={() => onChange(value.includes(o.value) ? value.filter((x) => x !== o.value) : [...value, o.value])} />
                <span className="truncate">{o.label}</span>
                {o.count != null && <span className="ml-auto text-[10px] text-slate-400">{o.count.toLocaleString()}</span>}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- one condition row ---------- */
function ConditionRow({ c, onChange, onRemove, options, selfId }: {
  c: SegmentCondition; onChange: (c: SegmentCondition) => void; onRemove: () => void; options: Options; selfId?: string;
}) {
  const field = SEGMENT_FIELD_MAP[c.field];
  const op = field?.operators.find((o) => o.id === c.operator) || field?.operators[0];
  const pickOptions: Opt[] = useMemo(() => {
    if (!field) return [];
    if (op?.kind === "tags") return options.tags.map((t) => ({ value: t, label: t }));
    const src = field.options;
    if (!src) return [];
    if (STATIC_OPTIONS[src]) return STATIC_OPTIONS[src];
    const list = (options as any)[src] as Opt[];
    return src === "segments" ? list.filter((s) => s.value !== selfId) : list;
  }, [field, op, options, selfId]);

  const setField = (id: string) => {
    const f = SEGMENT_FIELD_MAP[id];
    onChange({ field: id, operator: f.operators[0].id, value: null, value2: null });
  };
  const setOp = (id: string) => {
    const next = field.operators.find((o) => o.id === id)!;
    const keep = next.kind === op?.kind;
    onChange({ ...c, operator: id, value: keep ? c.value : null, value2: keep ? c.value2 : null });
  };

  const ready = conditionReady(c);
  return (
    <div className={`flex flex-col lg:flex-row gap-2 p-3 rounded-xl border ${ready ? "bg-white border-slate-200" : "bg-amber-50/40 border-amber-200"}`}>
      <select value={c.field} onChange={(e) => setField(e.target.value)} className={`${input} lg:w-64`}>
        {FIELD_GROUPS.map((g) => (
          <optgroup key={g} label={g}>
            {SEGMENT_FIELDS.filter((f) => f.group === g).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </optgroup>
        ))}
      </select>
      <select value={op?.id} onChange={(e) => setOp(e.target.value)} className={`${input} lg:w-60`}>
        {field?.operators.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <div className="flex-1 flex gap-2 min-w-0">
        {op?.kind === "text" && (
          <input value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })} placeholder={field.help || "Type a value"} className={input} />
        )}
        {(op?.kind === "number" || op?.kind === "days") && (
          <div className="flex items-center gap-2 w-full">
            <input type="number" min={0} value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })} className={input} />
            {op.kind === "days" && <span className="text-xs text-slate-500 shrink-0">days</span>}
          </div>
        )}
        {op?.kind === "number_range" && (
          <div className="flex items-center gap-2 w-full">
            <input type="number" value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })} className={input} placeholder="from" />
            <span className="text-xs text-slate-500">and</span>
            <input type="number" value={c.value2 ?? ""} onChange={(e) => onChange({ ...c, value2: e.target.value })} className={input} placeholder="to" />
          </div>
        )}
        {op?.kind === "date" && <input type="date" value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })} className={input} />}
        {op?.kind === "date_range" && (
          <div className="flex items-center gap-2 w-full">
            <input type="date" value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })} className={input} />
            <span className="text-xs text-slate-500">and</span>
            <input type="date" value={c.value2 ?? ""} onChange={(e) => onChange({ ...c, value2: e.target.value })} className={input} />
          </div>
        )}
        {(op?.kind === "tags" || op?.kind === "options") && (
          <MultiSelect options={pickOptions} value={Array.isArray(c.value) ? c.value : []} onChange={(v) => onChange({ ...c, value: v })} placeholder="Pick one or more…" />
        )}
        {op?.kind === "none" && <div className="flex-1 hidden lg:block" />}
        <button type="button" onClick={onRemove} title="Remove condition" className="p-2.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"><Trash2 size={16} /></button>
      </div>
    </div>
  );
}

function MatchToggle({ value, onChange, small }: { value: "all" | "any"; onChange: (v: "all" | "any") => void; small?: boolean }) {
  return (
    <div className={`inline-flex rounded-lg bg-slate-100 p-0.5 ${small ? "text-[11px]" : "text-xs"} font-bold`}>
      {(["all", "any"] as const).map((v) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={`px-3 py-1 rounded-md transition ${value === v ? "bg-white shadow text-indigo-700" : "text-slate-500"}`}>
          {v === "all" ? "ALL (and)" : "ANY (or)"}
        </button>
      ))}
    </div>
  );
}

const newCondition = (): SegmentCondition => ({ field: "tags", operator: "has_any", value: [], value2: null });

/* ========================================================= */
/* ---------- read an uploaded sheet into rows ---------- */
async function readSheet(file: File): Promise<string[][]> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, raw: false, defval: "" });
  return rows.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean));
}

function cleanPhone(raw: string, cc: string) {
  let s = String(raw || "").trim();
  if (/e\+?\d+$/i.test(s)) { const n = Number(s); if (!isNaN(n)) s = n.toFixed(0); }
  let d = s.replace(/\D/g, "").replace(/^0+/, "");
  if (d && d.length <= 10 && cc && !d.startsWith(cc)) d = cc + d;
  return d;
}

/** mode "list" = /segments, mode "builder" = /segments/create (?edit=<id> or ?copy=<id>) */
export default function SegmentsApp({ mode }: { mode: "list" | "builder" }) {
  const { status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [segments, setSegments] = useState<any[]>([]);
  const [options, setOptions] = useState<Options>(EMPTY_OPTIONS);
  const [q, setQ] = useState("");

  // builder
  const [editing, setEditing] = useState<{ id?: string } | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [def, setDef] = useState<SegmentDefinition>(emptyDefinition());
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ count: number; sample: any[] } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState("");

  // uploaded contacts (audience "upload")
  const [countryCode, setCountryCode] = useState("91");
  const [fileName, setFileName] = useState("");
  const [fileRows, setFileRows] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [phoneCol, setPhoneCol] = useState(0);
  const [nameCol, setNameCol] = useState(-1);
  const [pasteText, setPasteText] = useState("");
  const [uploadStats, setUploadStats] = useState({ invalid: 0, duplicates: 0 });

  // members modal
  const [viewing, setViewing] = useState<{ seg: any; contacts: any[] | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([
        fetch("/api/segments").then((r) => r.json()),
        fetch("/api/segments/options").then((r) => r.json()),
      ]);
      if (s.success) setSegments(s.segments);
      if (o.success) setOptions({ ...EMPTY_OPTIONS, ...o });
    } catch {
      toast.error("Couldn't load segments");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated") load();
    else if (status === "unauthenticated") window.location.href = "/";
  }, [status, load]);

  // Builder page: new, ?edit=<id> or ?copy=<id>
  const builderOpened = useRef(false);
  useEffect(() => {
    if (mode !== "builder" || status !== "authenticated" || builderOpened.current) return;
    builderOpened.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("edit") || params.get("copy");
    if (!id) { openBuilder(); return; }
    fetch(`/api/segments/${id}`).then((r) => r.json()).then((d) => {
      if (!d.success) { toast.error(d.error || "Segment not found"); openBuilder(); return; }
      openBuilder(d.segment, !params.get("edit"));
    }).catch(() => openBuilder());
    fetch("/api/settings").then((r) => r.json()).then((d) => {
      const c = d?.settings?.enabledCountries;
      if (c?.length) setCountryCode(String(c[0].code));
    }).catch(() => {});
  }, [mode, status]);

  /* ----- live preview (debounced) ----- */
  const defKey = JSON.stringify({ ...def, staticContacts: def.staticContacts?.length || 0, first: def.staticContacts?.[0]?.phone, last: def.staticContacts?.[(def.staticContacts?.length || 1) - 1]?.phone });
  useEffect(() => {
    if (!editing) return;
    setPreviewing(true);
    setPreviewError("");
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const d = await fetch("/api/segments/preview", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
          body: JSON.stringify({ ...def, selfId: editing.id }),
        }).then((r) => r.json());
        if (d.success) setPreview({ count: d.count, sample: d.sample });
        else { setPreview(null); setPreviewError(d.error || "Preview failed"); }
      } catch (e: any) {
        if (e?.name !== "AbortError") setPreviewError("Preview failed");
      } finally {
        if (!ctl.signal.aborted) setPreviewing(false);
      }
    }, 700);
    return () => { clearTimeout(t); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defKey, editing]);

  /* ----- builder helpers ----- */
  const openBuilder = (seg?: any, copy = false) => {
    if (seg) {
      setName(copy ? `${seg.name} (copy)` : seg.name);
      setDescription(seg.description || "");
      setDef({
        audience: seg.audience || "everyone",
        staticContacts: seg.staticContacts || [],
        baseSegments: seg.baseSegments || [],
        excludeSegments: seg.excludeSegments || [],
        match: seg.match || "all",
        groups: seg.groups?.length ? seg.groups : [{ match: "all", conditions: [] }],
      });
      setEditing(copy ? {} : { id: String(seg._id) });
    } else {
      setName(""); setDescription(""); setDef(emptyDefinition()); setEditing({});
    }
    setPreview(null);
    setFileName(""); setFileRows([]); setPasteText(""); setUploadStats({ invalid: 0, duplicates: 0 });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /* ----- uploaded contacts ----- */
  const applyUpload = (rows: { phone: string; name: string }[]) => {
    const seen = new Set<string>();
    const list: { phone: string; name: string }[] = [];
    let invalid = 0, duplicates = 0;
    for (const r of rows) {
      const p = cleanPhone(r.phone, countryCode);
      if (!p) continue;
      if (p.length < 10 || p.length > 15) { invalid++; continue; }
      const key = p.slice(-10);
      if (seen.has(key)) { duplicates++; continue; }
      seen.add(key);
      list.push({ phone: p, name: (r.name || "").trim() });
    }
    if (list.length > 100000) { toast.error("Up to 100,000 contacts per uploaded segment"); list.length = 100000; }
    setUploadStats({ invalid, duplicates });
    setDef((d) => ({ ...d, audience: "upload", baseSegments: [], staticContacts: list }));
    return list.length;
  };

  const fileContacts = (rows: string[][], header: boolean, pc: number, nc: number) =>
    rows.slice(header ? 1 : 0).map((r) => ({ phone: r[pc] || "", name: nc >= 0 ? r[nc] || "" : "" }));

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const rows = await readSheet(file);
      if (!rows.length) return toast.error("The file is empty");
      const head = rows[0].map((h) => h.toLowerCase());
      const looksHeader = head.some((h) => /phone|mobile|number|whatsapp|contact|name/.test(h));
      const pc = Math.max(0, head.findIndex((h) => /phone|mobile|number|whatsapp|contact/.test(h)));
      const nc = head.findIndex((h) => /name/.test(h));
      setFileName(file.name); setFileRows(rows); setHasHeader(looksHeader); setPhoneCol(pc); setNameCol(looksHeader ? nc : -1);
      const n = applyUpload(fileContacts(rows, looksHeader, pc, looksHeader ? nc : -1));
      toast.success(`Loaded ${n.toLocaleString()} numbers from ${file.name}`);
    } catch {
      toast.error("Couldn't read that file. Use .xlsx, .xls or .csv");
    }
  };

  const remapFile = (header: boolean, pc: number, nc: number) => {
    setHasHeader(header); setPhoneCol(pc); setNameCol(nc);
    applyUpload(fileContacts(fileRows, header, pc, nc));
  };

  const onPaste = () => {
    const rows = pasteText.split(/\n/).flatMap((line) => {
      const parts = line.split(/[,;\t]/).map((x) => x.trim()).filter(Boolean);
      if (!parts.length) return [];
      const phone = parts.find((x) => /\d{6,}/.test(x.replace(/\D/g, ""))) || "";
      const name = parts.find((x) => x !== phone && !/\d{6,}/.test(x.replace(/\D/g, ""))) || "";
      return [{ phone, name }];
    });
    const n = applyUpload(rows);
    setFileName(""); setFileRows([]);
    toast.success(`Added ${n.toLocaleString()} numbers`);
  };

  const setGroup = (gi: number, g: SegmentGroup) => setDef((d) => ({ ...d, groups: d.groups.map((x, i) => (i === gi ? g : x)) }));
  const removeGroup = (gi: number) => setDef((d) => ({ ...d, groups: d.groups.length > 1 ? d.groups.filter((_, i) => i !== gi) : [{ match: "all", conditions: [] }] }));

  const segmentOpts = options.segments.filter((s) => s.value !== editing?.id);

  const save = async () => {
    if (!name.trim()) return toast.error("Give the segment a name");
    const bad = def.groups.some((g) => g.conditions.some((c) => !conditionReady(c)));
    if (bad) return toast.error("Some conditions are not filled in (highlighted in yellow)");
    if (def.audience === "upload" && !def.staticContacts?.length) return toast.error("Upload a file or paste numbers first");
    setSaving(true);
    try {
      const d = await fetch(editing?.id ? `/api/segments/${editing.id}` : "/api/segments", {
        method: editing?.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, ...def }),
      }).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Save failed");
      toast.success(`Segment saved — ${Number(d.segment.lastCount || 0).toLocaleString()} contacts`);
      setTimeout(() => router.push("/segments"), 600);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (seg: any) => {
    if (!confirm(`Delete segment "${seg.name}"? Campaigns already created are not affected.`)) return;
    setBusyId(seg._id);
    try {
      const d = await fetch(`/api/segments/${seg._id}`, { method: "DELETE" }).then((r) => r.json());
      if (!d.success) throw new Error(d.error || "Delete failed");
      toast.success("Segment deleted");
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const fetchMembers = async (seg: any) => {
    const d = await fetch(`/api/segments/${seg._id}/contacts`).then((r) => r.json());
    if (!d.success) throw new Error(d.error || "Couldn't load contacts");
    setSegments((list) => list.map((s) => (s._id === seg._id ? { ...s, lastCount: d.contacts.length, lastComputedAt: new Date().toISOString() } : s)));
    return d.contacts as any[];
  };

  const view = async (seg: any) => {
    setViewing({ seg, contacts: null });
    try { setViewing({ seg, contacts: await fetchMembers(seg) }); }
    catch (e: any) { toast.error(e.message); setViewing(null); }
  };

  const exportXlsx = async (seg: any) => {
    setBusyId(seg._id);
    try {
      const contacts = await fetchMembers(seg);
      const ws = XLSX.utils.json_to_sheet(contacts.map((c) => ({ Name: c.name, Phone: c.phone, Tags: (c.tags || []).join(", ") })));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Contacts");
      XLSX.writeFile(wb, `${seg.name.replace(/[^\w-]+/g, "_")}.xlsx`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const refresh = async (seg: any) => {
    setBusyId(seg._id);
    try { const c = await fetchMembers(seg); toast.success(`${c.length.toLocaleString()} contacts right now`); }
    catch (e: any) { toast.error(e.message); }
    finally { setBusyId(null); }
  };

  const nameOf = (id: string) => options.segments.find((s) => s.value === id)?.label || "deleted segment";
  const describe = (seg: any) => {
    const n = (seg.groups || []).reduce((a: number, g: any) => a + (g.conditions?.length || 0), 0);
    const parts = [];
    if (seg.baseSegments?.length) parts.push(`from ${seg.baseSegments.map(nameOf).join(", ")}`);
    else parts.push(seg.audience === "contacts" ? "saved contacts" : seg.audience === "upload" ? `uploaded list (${Number(seg.staticCount || 0).toLocaleString()})` : "everyone");
    parts.push(`${n} condition${n === 1 ? "" : "s"}`);
    if (seg.excludeSegments?.length) parts.push(`minus ${seg.excludeSegments.map(nameOf).join(", ")}`);
    return parts.join(" · ");
  };

  const filtered = segments.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()));

  if (status === "loading" || loading) return <PageLoader />;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <ToastContainer position="top-right" autoClose={3000} />
      <Sidebar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:p-10 py-6 space-y-6">
          <PageHeader
            icon={Filter}
            description="Group contacts with conditions, then send any campaign to the whole group."
            title={mode === "builder" ? (editing?.id ? "Edit Segment" : "Create Segment") : "Segments"}
            actions={mode === "list" && (
              <Link href="/segments/create" className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 shadow-sm">
                <Plus size={16} /> Create segment
              </Link>
            )}
          />

          {/* ================= BUILDER ================= */}
          {mode === "builder" && !editing && <div className="flex justify-center py-16"><Loader2 className="animate-spin text-indigo-600" /></div>}
          {mode === "builder" && editing && (
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-5">
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <Link href="/segments" className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={15} /> Back to list</Link>
                    <span className="text-xs font-bold text-slate-400">{editing.id ? "Editing segment" : "New segment"}</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className={label}>Segment name</label>
                      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Hot leads – replied this week" className={input} />
                    </div>
                    <div className="space-y-1.5">
                      <label className={label}>Description (optional)</label>
                      <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} placeholder="What this group is for" className={input} />
                    </div>
                  </div>
                </div>

                {/* Who to start from */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center gap-2"><Layers size={16} className="text-indigo-600" /><h3 className="font-bold text-slate-800">1. Who to start from</h3></div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    {([
                      ["everyone", "Everyone", "Saved contacts + anyone you chatted with or sent a campaign to"],
                      ["contacts", "Saved contacts only", "Only people in your contact list"],
                      ["upload", "Upload contacts", "An Excel / CSV file or pasted numbers"],
                    ] as const).map(([v, t, d]) => (
                      <label key={v} className={`p-3 rounded-xl border cursor-pointer transition ${!def.baseSegments.length && def.audience === v ? "border-indigo-500 bg-indigo-50/60" : "border-slate-200 hover:bg-slate-50"} ${def.baseSegments.length ? "opacity-50" : ""}`}>
                        <div className="flex items-center gap-2">
                          <input type="radio" className="accent-indigo-600" checked={def.audience === v} disabled={def.baseSegments.length > 0} onChange={() => setDef({ ...def, audience: v })} />
                          <span className="font-semibold text-sm">{t}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 ml-5">{d}</p>
                      </label>
                    ))}
                  </div>

                  {def.audience === "upload" && !def.baseSegments.length && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
                      <div className="flex flex-wrap items-end gap-3">
                        <label className="flex-1 min-w-[220px] cursor-pointer rounded-xl border-2 border-dashed border-indigo-300 bg-white px-4 py-4 text-center hover:bg-indigo-50">
                          <input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt,.ods" onChange={onFile} className="hidden" />
                          <Upload size={18} className="mx-auto text-indigo-600" />
                          <p className="text-sm font-semibold text-indigo-700 mt-1">{fileName ? `Replace file (${fileName})` : "Upload Excel or CSV"}</p>
                          <p className="text-[11px] text-slate-500">A column with phone numbers, and optionally names</p>
                        </label>
                        <div className="space-y-1.5 w-28">
                          <label className={label}>Country code</label>
                          <input value={countryCode} onChange={(e) => setCountryCode(e.target.value.replace(/\D/g, ""))} className={input} />
                        </div>
                      </div>

                      {fileRows.length > 0 && (
                        <div className="grid sm:grid-cols-3 gap-3 items-end">
                          <div className="space-y-1.5">
                            <label className={label}>Phone column</label>
                            <select value={phoneCol} onChange={(e) => remapFile(hasHeader, Number(e.target.value), nameCol)} className={input}>
                              {fileRows[0].map((h, i) => <option key={i} value={i}>{hasHeader ? h || `Column ${i + 1}` : `Column ${i + 1} (${h})`}</option>)}
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className={label}>Name column</label>
                            <select value={nameCol} onChange={(e) => remapFile(hasHeader, phoneCol, Number(e.target.value))} className={input}>
                              <option value={-1}>— none —</option>
                              {fileRows[0].map((h, i) => <option key={i} value={i}>{hasHeader ? h || `Column ${i + 1}` : `Column ${i + 1} (${h})`}</option>)}
                            </select>
                          </div>
                          <label className="flex items-center gap-2 text-sm text-slate-600 pb-2.5">
                            <input type="checkbox" className="accent-indigo-600" checked={hasHeader} onChange={(e) => remapFile(e.target.checked, phoneCol, nameCol)} />
                            First row is a header
                          </label>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className={`${label} flex items-center gap-1`}><ClipboardPaste size={12} /> Or paste numbers</label>
                        <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={3} className={`${input} font-mono`}
                          placeholder={"One per line — optionally with a name\n9876543210, Riya\n919123456789"} />
                        <button type="button" onClick={onPaste} disabled={!pasteText.trim()} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-40">Use pasted numbers</button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="flex items-center gap-1.5 font-bold text-indigo-800"><FileSpreadsheet size={15} /> {(def.staticContacts?.length || 0).toLocaleString()} numbers in this list</span>
                        {uploadStats.invalid > 0 && <span className="text-xs text-amber-700">{uploadStats.invalid} invalid skipped</span>}
                        {uploadStats.duplicates > 0 && <span className="text-xs text-slate-500">{uploadStats.duplicates} duplicates removed</span>}
                        {!!def.staticContacts?.length && (
                          <button type="button" onClick={() => { setDef({ ...def, staticContacts: [] }); setFileName(""); setFileRows([]); }} className="text-xs text-rose-600 hover:underline">Clear list</button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">Conditions below still apply to this list — e.g. add “Opted out → no” to skip opted-out numbers.</p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className={label}>Or import from other segments</label>
                    <MultiSelect options={segmentOpts} value={def.baseSegments} onChange={(v) => setDef({ ...def, baseSegments: v })} placeholder="Start from the members of these segments (optional)" />
                    <p className="text-xs text-slate-500">Members of all picked segments are combined, then your conditions below filter them further.</p>
                  </div>
                  <div className="space-y-1.5">
                    <label className={`${label} flex items-center gap-1 text-rose-700`}><Ban size={12} /> Always exclude members of</label>
                    <MultiSelect color="rose" options={segmentOpts} value={def.excludeSegments} onChange={(v) => setDef({ ...def, excludeSegments: v })} placeholder="Segments to leave out (optional)" />
                  </div>
                </div>

                {/* Conditions */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2"><Filter size={16} className="text-indigo-600" /><h3 className="font-bold text-slate-800">2. Conditions</h3></div>
                    {def.groups.length > 1 && (
                      <div className="flex items-center gap-2 text-xs text-slate-500">Contact must match <MatchToggle value={def.match} onChange={(v) => setDef({ ...def, match: v })} /> groups</div>
                    )}
                  </div>

                  {def.groups.map((g, gi) => (
                    <div key={gi}>
                      {gi > 0 && <div className="flex justify-center -my-1 mb-3"><span className="px-3 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-black">{def.match === "all" ? "AND" : "OR"}</span></div>}
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-3 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
                            Group {gi + 1}: match <MatchToggle small value={g.match} onChange={(v) => setGroup(gi, { ...g, match: v })} /> of these
                          </div>
                          {def.groups.length > 1 && <button onClick={() => removeGroup(gi)} className="text-xs text-rose-600 hover:underline">Remove group</button>}
                        </div>
                        {g.conditions.length === 0 && <p className="text-xs text-slate-400 italic px-1">No conditions — everyone from step 1 is included.</p>}
                        {g.conditions.map((c, ci) => (
                          <div key={ci}>
                            {ci > 0 && <p className="text-[10px] font-black text-slate-400 pl-3 pb-1">{g.match === "all" ? "AND" : "OR"}</p>}
                            <ConditionRow c={c} options={options} selfId={editing.id}
                              onChange={(nc) => setGroup(gi, { ...g, conditions: g.conditions.map((x, i) => (i === ci ? nc : x)) })}
                              onRemove={() => setGroup(gi, { ...g, conditions: g.conditions.filter((_, i) => i !== ci) })} />
                          </div>
                        ))}
                        <button onClick={() => setGroup(gi, { ...g, conditions: [...g.conditions, newCondition()] })}
                          className="flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-800 px-1">
                          <Plus size={15} /> Add condition
                        </button>
                      </div>
                    </div>
                  ))}
                  <button onClick={() => setDef({ ...def, groups: [...def.groups, { match: "all", conditions: [newCondition()] }] })}
                    className="w-full py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5">
                    <Plus size={15} /> Add another group
                  </button>
                </div>
              </div>

              {/* Preview + save */}
              <div className="space-y-4 lg:sticky lg:top-6 self-start">
                <div className="bg-gradient-to-br from-indigo-600 to-violet-600 text-white p-5 rounded-2xl shadow-sm">
                  <p className="text-xs font-bold uppercase tracking-widest opacity-80">Matching contacts</p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-4xl font-black">{preview ? preview.count.toLocaleString() : "—"}</span>
                    {previewing && <Loader2 size={20} className="animate-spin opacity-80" />}
                  </div>
                  {previewError && <p className="text-xs mt-2 bg-white/15 rounded-lg p-2">{previewError}</p>}
                  <button onClick={save} disabled={saving} className="mt-4 w-full py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-sm flex items-center justify-center gap-2 hover:bg-indigo-50 disabled:opacity-60">
                    {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save segment
                  </button>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <p className="px-4 py-3 text-xs font-bold text-slate-500 border-b border-slate-100">Preview {preview && preview.count > 100 ? "(first 100)" : ""}</p>
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
                    {preview?.sample.length === 0 && <p className="p-4 text-sm text-slate-400 italic">No contacts match yet.</p>}
                    {preview?.sample.map((m: any) => (
                      <div key={m.phone} className="px-4 py-2.5">
                        <p className="text-sm font-semibold text-slate-800 truncate">{m.name || "Unknown"}</p>
                        <p className="text-xs text-slate-500 font-mono">+{m.phone}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= LIST ================= */}
          {mode === "list" && (
            <>
              {segments.length > 0 && (
                <div className="relative max-w-sm">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search segments" className={`${input} pl-9`} />
                </div>
              )}
              {segments.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 flex items-center justify-center"><Filter className="text-indigo-600" /></div>
                  <h3 className="mt-4 font-bold text-slate-800">No segments yet</h3>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">Make a group like “Replied in the last 7 days but no order”, then pick it in any campaign under “Load from segment”.</p>
                  <Link href="/segments/create" className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700"><Plus size={16} /> Create your first segment</Link>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filtered.map((s) => (
                    <div key={s._id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-slate-800 truncate">{s.name}</h3>
                          {s.description && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{s.description}</p>}
                        </div>
                        <span className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">
                          <Users size={12} /> {s.lastCount == null ? "—" : Number(s.lastCount).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-3">{describe(s)}</p>
                      {s.lastComputedAt && <p className="text-[11px] text-slate-400 mt-1">Counted {new Date(s.lastComputedAt).toLocaleString()}</p>}
                      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap gap-1.5">
                        <button onClick={() => view(s)} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 flex items-center gap-1"><Eye size={13} /> Contacts</button>
                        <Link href={`/segments/create?edit=${s._id}`} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 flex items-center gap-1"><Pencil size={13} /> Edit</Link>
                        <Link href={`/segments/create?copy=${s._id}`} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 flex items-center gap-1"><Copy size={13} /> Duplicate</Link>
                        <button onClick={() => refresh(s)} disabled={busyId === s._id} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 flex items-center gap-1 disabled:opacity-50"><RefreshCw size={13} className={busyId === s._id ? "animate-spin" : ""} /> Recount</button>
                        <button onClick={() => exportXlsx(s)} disabled={busyId === s._id} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 flex items-center gap-1 disabled:opacity-50"><Download size={13} /> Excel</button>
                        <button onClick={() => remove(s)} disabled={busyId === s._id} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 flex items-center gap-1 disabled:opacity-50"><Trash2 size={13} /> Delete</button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Link href={`/campaigns/create?segment=${s._id}`} className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 flex items-center gap-1"><Megaphone size={13} /> Send campaign</Link>
                        <Link href={`/drip-campaigns/create?segment=${s._id}`} className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 flex items-center gap-1"><Droplets size={13} /> Start drip</Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Members modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={() => setViewing(null)}>
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[80vh] flex flex-col shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold">{viewing.seg.name}</h3>
                <p className="text-xs text-slate-500">{viewing.contacts ? `${viewing.contacts.length.toLocaleString()} contacts` : "Loading…"}</p>
              </div>
              <button onClick={() => setViewing(null)} className="p-2 rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100">
              {!viewing.contacts && <div className="p-8 flex justify-center"><Loader2 className="animate-spin text-indigo-600" /></div>}
              {viewing.contacts?.slice(0, 500).map((c) => (
                <div key={c.phone} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{c.name || "Unknown"}</p>
                    <p className="text-xs text-slate-500 font-mono">+{c.phone}</p>
                  </div>
                  <div className="flex flex-wrap gap-1 justify-end">
                    {(c.tags || []).slice(0, 3).map((t: string) => <span key={t} className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] text-slate-600">{t}</span>)}
                    <MessageContactButton phone={c.phone} />
                  </div>
                </div>
              ))}
              {viewing.contacts && viewing.contacts.length > 500 && <p className="p-3 text-xs text-center text-slate-400">Showing the first 500. Use Excel export for the full list.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
