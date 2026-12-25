/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MessageContactButton from "@/components/MessageContactButton";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { toast } from "react-toastify";
import {
  Contact as ContactIcon, Plus, Search, Upload, Download, Trash2, Pencil, X, Loader2, Tag as TagIcon,
  SlidersHorizontal, ChevronLeft, ChevronRight, Check, Gauge, Merge, Infinity as InfinityIcon,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import { fullNumber } from "@/lib/phone";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";

type Field = { _id: string; key: string; label: string; type: "text" | "number" | "date" | "select"; options: string[] };
type Contact = {
  _id: string; name: string; phone: string; email?: string; notes?: string; tags: string[];
  customFields?: Record<string, string>; source?: string; createdAt: string;
};

const PAGE_SIZE = 25;
const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors disabled:opacity-50";
const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20";

export default function ContactsPage() {
  const { status } = useSession();
  const router = useRouter();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [allTags, setAllTags] = useState<{ name: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [first, setFirst] = useState(true);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [tag, setTag] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [editing, setEditing] = useState<Partial<Contact> | null>(null);
  const [showFields, setShowFields] = useState(false);
  const [merging, setMerging] = useState(false);
  const [bulkTag, setBulkTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
  }, [status, router]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(1), [debouncedQ, tag]);

  const loadFields = useCallback(() => {
    fetch("/api/contact-fields").then((r) => r.json()).then((d) => setFields(d.fields || [])).catch(() => {});
  }, []);
  const loadLimit = useCallback(() => {
    fetch("/api/user/limits?resource=contacts").then((r) => r.json()).then((d) => setLimit(d?.success ? d : null)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (debouncedQ) sp.set("q", debouncedQ);
      if (tag) sp.set("tag", tag);
      const d = await fetch(`/api/contacts/manage?${sp}`).then((r) => r.json());
      if (d.error) throw new Error(d.error);
      setContacts(d.contacts || []);
      setTotal(d.total || 0);
      setPages(d.pages || 1);
      setAllTags(d.tags || []);
      setSelected(new Set());
    } catch (e: any) {
      toast.error(e.message || "Couldn't load contacts");
    } finally {
      setLoading(false);
      setFirst(false);
    }
  }, [page, debouncedQ, tag]);

  useEffect(() => {
    if (status !== "authenticated") return;
    load();
  }, [status, load]);
  useEffect(() => {
    if (status !== "authenticated") return;
    loadFields();
    loadLimit();
  }, [status, loadFields, loadLimit]);

  const allOnPage = contacts.length > 0 && contacts.every((c) => selected.has(c._id));
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(contacts.map((c) => c._id)));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const bulk = async (method: "PATCH" | "DELETE", body: any, done: string) => {
    setBusy(true);
    try {
      const d = await fetch("/api/contacts/manage", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...selected], ...body }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.error);
      toast.success(done);
      setBulkTag("");
      load();
    } catch (e: any) {
      toast.error(e.message || "Failed");
    } finally {
      setBusy(false);
    }
  };

  const exportAll = async () => {
    const sp = new URLSearchParams({ all: "1" });
    if (debouncedQ) sp.set("q", debouncedQ);
    if (tag) sp.set("tag", tag);
    const d = await fetch(`/api/contacts/manage?${sp}`).then((r) => r.json());
    const rows = (d.contacts || []).map((c: Contact) => {
      const row: Record<string, any> = { Name: c.name, Phone: c.phone, Email: c.email || "", Tags: (c.tags || []).join(", "), Notes: c.notes || "" };
      fields.forEach((f) => (row[f.label] = c.customFields?.[f.key] || ""));
      row["Added"] = new Date(c.createdAt).toLocaleDateString("en-IN");
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Contacts");
    XLSX.writeFile(wb, `contacts-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const { countries, code, setCode } = useCountries();
  const importFile = async (file: File) => {
    setBusy(true);
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw: any[] = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
      const find = (row: any, names: string[]) => {
        const k = Object.keys(row).find((h) => names.includes(h.toLowerCase().trim()));
        return k ? row[k] : "";
      };
      const byLabel = new Map(fields.map((f) => [f.label.toLowerCase(), f.key]));
      fields.forEach((f) => byLabel.set(f.key, f.key));
      const rows = raw.map((r) => {
        const customFields: Record<string, string> = {};
        Object.keys(r).forEach((h) => {
          const key = byLabel.get(h.toLowerCase().trim());
          if (key) customFields[key] = r[h];
        });
        return {
          name: find(r, ["name", "full name", "contact name"]),
          phone: find(r, ["phone", "phone number", "mobile", "number", "whatsapp", "whatsapp number"]),
          email: find(r, ["email", "e-mail"]),
          notes: find(r, ["notes", "note"]),
          tags: find(r, ["tags", "tag"]),
          customFields,
        };
      });
      if (!rows.length) throw new Error("The file has no rows");
      const d = await fetch("/api/contacts/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contacts: rows, countryCode: code }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.error);
      toast.success(`Imported: ${d.added} new, ${d.updated} updated${d.invalid ? `, ${d.invalid} invalid` : ""}${d.skippedByLimit ? `, ${d.skippedByLimit} skipped (limit)` : ""}`);
      setPage(1);
      load();
      loadLimit();
    } catch (e: any) {
      toast.error(e.message || "Import failed");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const limitActive = limit && limit.limit !== -1 && limit.period !== "unlimited";

  if (status === "loading" || (first && loading)) return <PageLoader />;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 min-h-screen">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:p-10 space-y-6 py-6">
          <PageHeader
            icon={ContactIcon}
            title="Contacts"
            description="Everyone who has messaged you or was added here. Edit details, tags and custom fields."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {limit && (
                  <span className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600">
                    {limitActive ? (<><Gauge size={14} /> {limit.currentUsage}/{limit.limit} added{limit.period !== "total" ? ` / ${limit.period}` : ""}</>) : (<><InfinityIcon size={14} /> Unlimited</>)}
                  </span>
                )}
                <button onClick={() => setShowFields(true)} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
                  <SlidersHorizontal size={15} /> Custom fields
                </button>
                <button onClick={() => fileRef.current?.click()} disabled={busy} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
                  <Upload size={15} /> Import
                </button>
                <button onClick={() => setMerging(true)} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
                  <Merge size={15} /> Merge duplicates
                </button>
                <button onClick={exportAll} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
                  <Download size={15} /> Export
                </button>
                <button onClick={() => setEditing({ tags: [], customFields: {} })} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
                  <Plus size={15} /> Add contact
                </button>
                <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
              </div>
            }
          />

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or email" className={`${inputCls} pl-9`} />
              </div>
              <select value={tag} onChange={(e) => setTag(e.target.value)} className={`${inputCls} sm:w-56`}>
                <option value="">All tags</option>
                <option value="__none">No tags</option>
                {allTags.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.count})</option>)}
              </select>
              <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">{total.toLocaleString("en-IN")} contacts</span>
            </div>

            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-emerald-50/60 px-4 py-2.5 text-sm">
                <span className="font-semibold text-emerald-800">{selected.size} selected</span>
                <input list="contact-tags" value={bulkTag} onChange={(e) => setBulkTag(e.target.value)} placeholder="Tag name" className="rounded-lg border border-slate-200 px-2 py-1 text-sm" />
                <button disabled={busy || !bulkTag.trim()} onClick={() => bulk("PATCH", { action: "addTag", tags: [bulkTag] }, "Tag added")} className={`${btn} !py-1 bg-white border border-slate-200 text-slate-700`}><TagIcon size={13} /> Add tag</button>
                <button disabled={busy || !bulkTag.trim()} onClick={() => bulk("PATCH", { action: "removeTag", tags: [bulkTag] }, "Tag removed")} className={`${btn} !py-1 bg-white border border-slate-200 text-slate-700`}>Remove tag</button>
                <button
                  disabled={busy}
                  onClick={() => confirm(`Delete ${selected.size} contact(s)? This can't be undone.`) && bulk("DELETE", {}, "Contacts deleted")}
                  className={`${btn} !py-1 ml-auto bg-red-50 border border-red-200 text-red-600`}
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            )}
            <datalist id="contact-tags">{allTags.map((t) => <option key={t.name} value={t.name} />)}</datalist>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-10 px-4 py-3"><input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select all on page" /></th>
                    <th className="px-3 py-3">Name</th>
                    <th className="px-3 py-3">Phone</th>
                    <th className="px-3 py-3">Tags</th>
                    {fields.slice(0, 4).map((f) => <th key={f.key} className="px-3 py-3 whitespace-nowrap">{f.label}</th>)}
                    <th className="px-3 py-3">Added</th>
                    <th className="w-20 px-3 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={7 + Math.min(4, fields.length)} className="py-12 text-center text-slate-400"><Loader2 className="mx-auto animate-spin" size={20} /></td></tr>
                  ) : contacts.length === 0 ? (
                    <tr><td colSpan={7 + Math.min(4, fields.length)} className="py-12 text-center text-slate-400">No contacts found.</td></tr>
                  ) : (
                    contacts.map((c) => (
                      <tr key={c._id} className={`hover:bg-slate-50/60 ${selected.has(c._id) ? "bg-emerald-50/40" : ""}`}>
                        <td className="px-4 py-2.5"><input type="checkbox" checked={selected.has(c._id)} onChange={() => toggle(c._id)} aria-label={`Select ${c.name}`} /></td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">{c.name && c.name !== "Unknown" ? c.name : <span className="text-slate-400">No name</span>}</p>
                          {c.email && <p className="text-xs text-slate-500">{c.email}</p>}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-700">+{c.phone.replace(/^\+/, "")}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {(c.tags || []).slice(0, 4).map((t) => <span key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">{t}</span>)}
                            {(c.tags || []).length > 4 && <span className="text-[10px] text-slate-400">+{c.tags.length - 4}</span>}
                          </div>
                        </td>
                        {fields.slice(0, 4).map((f) => <td key={f.key} className="px-3 py-2.5 text-xs text-slate-600">{c.customFields?.[f.key] || "—"}</td>)}
                        <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">{new Date(c.createdAt).toLocaleDateString("en-IN")}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <MessageContactButton phone={c.phone} iconOnly className="mr-1 align-middle" />
                          <button onClick={() => setEditing(c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Edit ${c.name}`}><Pencil size={14} /></button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <span>Page {page} of {pages}</span>
              <div className="flex gap-1">
                <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
                <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500">
            <p>Import an Excel or CSV file with columns like Name, Phone, Email, Tags (comma separated), Notes and your custom field names. Imported numbers without a country code are from</p>
            <CountrySelect value={code} onChange={setCode} countries={countries} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700" />
          </div>
        </div>
      </main>

      {editing && (
        <ContactModal
          contact={editing}
          fields={fields}
          tags={allTags.map((t) => t.name)}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
            loadLimit();
          }}
        />
      )}
      {merging && <MergeModal onClose={() => setMerging(false)} onMerged={load} />}
      {showFields && <FieldsModal fields={fields} onClose={() => setShowFields(false)} onChanged={loadFields} />}
    </div>
  );
}

function Modal({ title, onClose, children, footer }: any) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

type Twin = { id: string; phone: string; result: { name: string; email: string; tags: string[] }; contacts: { phone: string; name: string; tags: string[] }[] };

/** People saved more than once under the same number, written in different ways. */
function MergeModal({ onClose, onMerged }: { onClose: () => void; onMerged: () => void }) {
  const [list, setList] = useState<{ total: number; groups: Twin[] } | null>(null);
  const [off, setOff] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const read = useCallback(() => {
    fetch("/api/contacts/duplicates", { cache: "no-store" }).then((r) => r.json()).then((d) => (d.success ? setList(d) : setError(d.message))).catch(() => setError("Could not load the list. Please try again."));
  }, []);
  useEffect(read, [read]);
  const chosen = (list?.groups || []).filter((g) => !off.includes(g.id));
  const all = !!list && !off.length;
  const count = all ? list!.total : chosen.length;
  const merge = async () => {
    if (!confirm(`Merge ${count} ${count === 1 ? "person" : "people"}? The extra copies are deleted. This can't be undone.`)) return;
    setSaving(true);
    try {
      const d = await fetch("/api/contacts/duplicates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(all ? { all: true } : { ids: chosen.map((g) => g.id) }) }).then((r) => r.json());
      if (!d.success) throw new Error(d.message);
      toast.success(`${d.merged} merged, ${d.removed} extra ${d.removed === 1 ? "copy" : "copies"} deleted${d.failed ? `, ${d.failed} not possible` : ""}`);
      setOff([]);
      onMerged();
      read();
    } catch (e: any) {
      toast.error(e.message || "Could not merge");
    }
    setSaving(false);
  };
  return (
    <Modal title="Merge duplicates" onClose={onClose} footer={
      <>
        <button onClick={onClose} className={`${btn} border border-slate-200 text-slate-700`}>Close</button>
        {!!list?.total && <button onClick={merge} disabled={saving || !count} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Merge size={14} />} Merge {count}</button>}
      </>
    }>
      <p className="text-sm text-slate-600">The same number saved in different ways, like 98765 43210 and +91 98765 43210. Tags and notes of all copies are kept. For the name and email, the newest one is kept.</p>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!list && !error && <Loader2 className="mx-auto animate-spin text-emerald-600" />}
      {list && !list.total && <p className="rounded-xl bg-emerald-50 px-3 py-6 text-center text-sm font-semibold text-emerald-800">No duplicates. Every person is saved once.</p>}
      {list?.groups.map((g) => (
        <label key={g.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
          <input type="checkbox" checked={!off.includes(g.id)} onChange={() => setOff(off.includes(g.id) ? off.filter((x) => x !== g.id) : [...off, g.id])} className="mt-1 h-4 w-4 accent-emerald-600" />
          <span className="min-w-0 text-sm">
            <b className="text-slate-900">{g.result.name === "Unknown" ? "No name" : g.result.name}</b> <span className="text-slate-600">+{g.phone}</span>
            {!!g.result.tags.length && <span className="block text-xs text-slate-600">Tags: {g.result.tags.join(", ")}</span>}
            <span className="block text-xs text-slate-500">Now saved as {g.contacts.map((c) => `${c.phone}${c.name && c.name !== "Unknown" ? ` (${c.name})` : ""}`).join(" and ")}</span>
          </span>
        </label>
      ))}
      {!!list && list.total > list.groups.length && <p className="text-xs text-slate-500">The first {list.groups.length} of {list.total} are shown. With all boxes ticked, all {list.total} are merged.</p>}
    </Modal>
  );
}

function ContactModal({ contact, fields, tags, onClose, onSaved }: { contact: Partial<Contact>; fields: Field[]; tags: string[]; onClose: () => void; onSaved: () => void }) {
  const isNew = !contact._id;
  const { countries, code, setCode } = useCountries();
  const [form, setForm] = useState({
    name: contact.name && contact.name !== "Unknown" ? contact.name : "",
    phone: contact.phone || "",
    email: contact.email || "",
    notes: contact.notes || "",
    tags: contact.tags || [],
    customFields: { ...(contact.customFields || {}) } as Record<string, string>,
  });
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);
  const suggestions = useMemo(() => tags.filter((t) => !form.tags.includes(t) && t.toLowerCase().includes(tagInput.toLowerCase())).slice(0, 8), [tags, form.tags, tagInput]);

  const addTag = (t: string) => {
    const v = t.trim();
    if (v && !form.tags.includes(v)) setForm({ ...form, tags: [...form.tags, v] });
    setTagInput("");
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = isNew
        ? await fetch("/api/contacts/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, phone: `+${fullNumber(form.phone, code)}` }) })
        : await fetch(`/api/contacts/manage/${contact._id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      toast.success(isNew ? (d.added ? "Contact added" : "Contact already existed — updated") : "Contact saved");
      onSaved();
    } catch (e: any) {
      toast.error(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm("Delete this contact? This can't be undone.")) return;
    const d = await fetch(`/api/contacts/manage/${contact._id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) {
      toast.success("Contact deleted");
      onSaved();
    } else toast.error(d.error || "Delete failed");
  };

  return (
    <Modal
      title={isNew ? "Add contact" : "Edit contact"}
      onClose={onClose}
      footer={
        <>
          {!isNew && <button onClick={remove} className={`${btn} mr-auto text-red-600 hover:bg-red-50`}><Trash2 size={14} /> Delete</button>}
          <button onClick={onClose} className={`${btn} border border-slate-200 text-slate-700`}>Cancel</button>
          <button onClick={save} disabled={saving || (isNew && !form.phone.trim())} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 sm:col-span-1 text-xs font-semibold text-slate-600">Name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${inputCls} mt-1`} />
        </label>
        {isNew && (
          <label className="col-span-2 sm:col-span-1 text-xs font-semibold text-slate-600">Country
            <CountrySelect value={code} onChange={setCode} countries={countries} className={`${inputCls} mt-1`} />
          </label>
        )}
        <label className="col-span-2 sm:col-span-1 text-xs font-semibold text-slate-600">Phone
          <input value={form.phone} disabled={!isNew} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder={code === "91" ? "98765 43210" : "Phone number"} className={`${inputCls} mt-1 disabled:bg-slate-50 disabled:text-slate-500`} />
        </label>
        <label className="col-span-2 text-xs font-semibold text-slate-600">Email
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${inputCls} mt-1`} />
        </label>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold text-slate-600">Tags</p>
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 p-2">
          {form.tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
              {t}
              <button onClick={() => setForm({ ...form, tags: form.tags.filter((x) => x !== t) })} aria-label={`Remove ${t}`}><X size={11} /></button>
            </span>
          ))}
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag(tagInput);
              }
            }}
            placeholder="Type a tag and press Enter"
            className="min-w-[140px] flex-1 border-0 text-sm outline-none"
          />
        </div>
        {tagInput && suggestions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {suggestions.map((t) => <button key={t} onClick={() => addTag(t)} className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50">{t}</button>)}
          </div>
        )}
      </div>

      {fields.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {fields.map((f) => {
            const val = form.customFields[f.key] || "";
            const set = (v: string) => setForm({ ...form, customFields: { ...form.customFields, [f.key]: v } });
            return (
              <label key={f.key} className="col-span-2 sm:col-span-1 text-xs font-semibold text-slate-600">
                {f.label}
                {f.type === "select" ? (
                  <select value={val} onChange={(e) => set(e.target.value)} className={`${inputCls} mt-1`}>
                    <option value="">—</option>
                    {f.options.map((o) => <option key={o}>{o}</option>)}
                  </select>
                ) : (
                  <input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={val} onChange={(e) => set(e.target.value)} className={`${inputCls} mt-1`} />
                )}
              </label>
            );
          })}
        </div>
      )}

      <label className="block text-xs font-semibold text-slate-600">Notes
        <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} className={`${inputCls} mt-1 resize-none`} />
      </label>
    </Modal>
  );
}

function FieldsModal({ fields, onClose, onChanged }: { fields: Field[]; onClose: () => void; onChanged: () => void }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState<Field["type"]>("text");
  const [options, setOptions] = useState("");
  const [saving, setSaving] = useState(false);

  const create = async () => {
    setSaving(true);
    try {
      const d = await fetch("/api/contact-fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, type, options: options.split(",").map((o) => o.trim()).filter(Boolean) }),
      }).then((r) => r.json());
      if (!d.success) throw new Error(d.error);
      toast.success("Field added");
      setLabel("");
      setOptions("");
      onChanged();
    } catch (e: any) {
      toast.error(e.message || "Failed");
    } finally {
      setSaving(false);
    }
  };

  const rename = async (f: Field) => {
    const next = prompt("New name for this field", f.label);
    if (!next?.trim()) return;
    const d = await fetch(`/api/contact-fields/${f._id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: next }) }).then((r) => r.json());
    if (d.success) onChanged();
    else toast.error(d.error || "Failed");
  };

  const remove = async (f: Field) => {
    if (!confirm(`Delete "${f.label}"? Its value is removed from every contact. This can't be undone.`)) return;
    const d = await fetch(`/api/contact-fields/${f._id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) {
      toast.success("Field deleted");
      onChanged();
    } else toast.error(d.error || "Failed");
  };

  return (
    <Modal title="Custom contact fields" onClose={onClose}>
      <p className="text-xs text-slate-500">
        Extra details you keep for each contact, like City or Budget. Use them in messages and webhooks as <code className="rounded bg-slate-100 px-1">{"{{field:key}}"}</code>, and in workflow conditions.
      </p>
      <div className="space-y-2">
        {fields.length === 0 && <p className="text-sm text-slate-400">No custom fields yet.</p>}
        {fields.map((f) => (
          <div key={f._id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{f.label}</p>
              <p className="text-[11px] text-slate-500">
                {f.type}{f.type === "select" ? `: ${f.options.join(", ")}` : ""} · <code>{`{{field:${f.key}}}`}</code>
              </p>
            </div>
            <button onClick={() => rename(f)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label={`Rename ${f.label}`}><Pencil size={14} /></button>
            <button onClick={() => remove(f)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500" aria-label={`Delete ${f.label}`}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-xl bg-slate-50 p-3">
        <p className="text-xs font-bold text-slate-700">Add a field</p>
        <div className="flex gap-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Field name, e.g. City" className={inputCls} />
          <select value={type} onChange={(e) => setType(e.target.value as Field["type"])} className={`${inputCls} !w-32`}>
            <option value="text">Text</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
            <option value="select">Dropdown</option>
          </select>
        </div>
        {type === "select" && <input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Options, comma separated" className={inputCls} />}
        <button onClick={create} disabled={saving || !label.trim()} className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add field
        </button>
      </div>
    </Modal>
  );
}
