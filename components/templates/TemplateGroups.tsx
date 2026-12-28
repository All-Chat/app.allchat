"use client";

/** Template groups at Meta: put templates together and see their numbers as one (app/api/templates/groups). */
import { useEffect, useRef, useState } from "react";
import { FolderOpen, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import { NUMBER_DAYS, type GroupNumbers } from "@/lib/template-groups";
import { languageName } from "@/lib/template-languages";

type Tpl = { id: string; name: string; language: string; status?: string };
type Group = { id: string; name: string; description: string; templates: Tpl[] };
const API = "/api/templates/groups";
const NUMBERS: { key: keyof GroupNumbers; name: string }[] = [{ key: "sent", name: "Sent" }, { key: "delivered", name: "Delivered" }, { key: "read", name: "Read" }, { key: "clicked", name: "Clicked" }];

function Editor({ group, groups, onClose, onSaved }: { group: Group | null; groups: Group[]; onClose: () => void; onSaved: (g: Group) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(group?.name || "");
  const [description, setDescription] = useState(group?.description || "");
  const [picked, setPicked] = useState<string[]>(group?.templates.map((t) => t.id) || []);
  const [all, setAll] = useState<Tpl[] | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    box.current?.showModal();
    call<{ success: boolean; templates: Tpl[] }>("/api/templates/list").then((d) => {
      const list = d.templates.map((t) => ({ ...t, id: String(t.id) }));
      setAll(list);
      // A template deleted in the meantime can't stay in the group
      setPicked((ids) => ids.filter((id) => list.some((t) => t.id === id)));
    }).catch((e: Error) => { setAll([]); setError(e.message); });
  }, []);
  const save = async () => {
    setError(""); setBusy(true);
    try { onSaved((await call<{ success: boolean; group: Group }>(API, group ? "PATCH" : "POST", { id: group?.id, name, description, templates: picked })).group); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const groupOf = (id: string) => groups.find((g) => g.id !== group?.id && g.templates.some((t) => t.id === id))?.name;
  const list = (all || []).filter((t) => t.name.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="group-title" className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl p-0 backdrop:bg-black/60">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <h2 id="group-title" className="text-base font-bold text-slate-900">{group ? "Change group" : "New group"}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-500 hover:text-slate-900"><X size={18} /></button>
      </div>
      <div className="space-y-4 p-5">
        <label className={label}>Name<input className={field} maxLength={256} placeholder="Diwali offers" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className={label}>Description<textarea className={field} rows={2} required maxLength={512} placeholder="All offers for Diwali 2026" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <fieldset>
          <legend className={label}>Templates ({picked.length} chosen)</legend>
          <input type="search" aria-label="Search templates" placeholder="Search templates" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200">
            {!all ? <p role="status" className="flex items-center gap-2 p-4 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" /> Loading your templates…</p>
              : !list.length ? <p className="p-4 text-sm text-slate-600">{all.length ? "No template fits your search." : "You have no templates yet."}</p>
              : list.map((t) => {
                const other = groupOf(t.id);
                return (
                  <label key={t.id} className={`flex items-start gap-3 border-b border-slate-100 px-3 py-2.5 last:border-b-0 ${other ? "" : "cursor-pointer hover:bg-slate-50"}`}>
                    <input type="checkbox" disabled={!!other} checked={picked.includes(t.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((id) => id !== t.id))} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                    <span className="min-w-0"><span className="block break-all text-sm font-semibold text-slate-900">{t.name}</span><span className="block text-xs text-slate-600">{languageName(t.language)}{other ? `, already in "${other}"` : ""}</span></span>
                  </label>
                );
              })}
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="button" onClick={save} disabled={busy || !name.trim() || !description.trim() || !picked.length} className={`${mainBtn} w-full`}>{busy && <Loader2 size={16} className="animate-spin" />}{group ? "Save changes" : "Make group"}</button>
      </div>
    </dialog>
  );
}

export default function TemplateGroups() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [numbers, setNumbers] = useState<Record<string, GroupNumbers> | null>(null);
  const [noNumbers, setNoNumbers] = useState("");
  const [editing, setEditing] = useState<Group | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const loadNumbers = () => call<{ success: boolean; numbers: Record<string, GroupNumbers> }>(`${API}?numbers=1`).then((d) => { setNumbers(d.numbers); setNoNumbers(""); }).catch((e: Error) => setNoNumbers(e.message));
  useEffect(() => {
    call<{ success: boolean; groups: Group[] }>(API).then((d) => { setGroups(d.groups); if (d.groups.length) loadNumbers(); }).catch((e: Error) => { setGroups([]); setError(e.message); });
  }, []);

  const saved = (g: Group) => {
    setGroups((list) => (list!.some((x) => x.id === g.id) ? list!.map((x) => (x.id === g.id ? g : x)) : [g, ...list!]));
    setEditing(null);
    loadNumbers();
  };
  const remove = async (g: Group) => {
    if (!window.confirm(`Delete the group "${g.name}"? Its templates stay.`)) return;
    setError(""); setBusy(g.id);
    try { await call(`${API}?id=${encodeURIComponent(g.id)}`, "DELETE"); setGroups((list) => list!.filter((x) => x.id !== g.id)); } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  const countOn = async () => {
    if (!window.confirm("Meta will count sent, read and clicked messages of your WhatsApp account. This can't be switched off again. Continue?")) return;
    setError(""); setBusy("count");
    try { await call(API, "POST", { countOn: true }); await loadNumbers(); } catch (e) { setError((e as Error).message); }
    setBusy("");
  };

  return (
    <Shell>
      <PageHeader icon={FolderOpen} title="Template Groups" description="Put templates together, like all Diwali offers, and see their results as one." actions={<button type="button" onClick={() => setEditing("new")} className={headerBtn.primary}><Plus size={16} /> New group</button>} />
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {noNumbers && groups && groups.length > 0 && (
        <div className={`${card} flex flex-wrap items-center gap-4`}>
          <p className="min-w-0 flex-1 text-sm text-slate-700">Meta gave no numbers for your groups: {noNumbers} If counting is not on for your account yet, switch it on here.</p>
          <button type="button" onClick={countOn} disabled={busy === "count"} className={plainBtn}>{busy === "count" && <Loader2 size={16} className="animate-spin" />}Switch counting on</button>
        </div>
      )}
      {!groups ? <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600"><Loader2 size={18} className="animate-spin" /> Loading your groups…</p>
        : !groups.length ? !error && <div className={`${card} py-12 text-center text-sm text-slate-700`}>No groups yet. Groups made in WhatsApp Manager are not shown here, because Meta does not share that list.</div>
        : (
          <ul className="space-y-4">
            {groups.map((g) => (
              <li key={g.id} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><h2 className="break-words text-base font-bold text-slate-900">{g.name}</h2>{g.description && <p className="break-words text-sm text-slate-600">{g.description}</p>}</div>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => setEditing(g)} aria-label={`Change ${g.name}`} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Pencil size={16} /></button>
                    <button type="button" onClick={() => remove(g)} disabled={busy === g.id} aria-label={`Delete ${g.name}`} className="rounded-lg p-2 text-slate-600 hover:bg-red-50 hover:text-red-700">{busy === g.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}</button>
                  </div>
                </div>
                {numbers && (
                  <>
                    <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                      {NUMBERS.map((n) => <div key={n.key}><dt className="text-xs text-slate-600">{n.name}</dt><dd className="text-xl font-bold tabular-nums text-slate-900">{(numbers[g.id]?.[n.key] || 0).toLocaleString("en-IN")}</dd></div>)}
                    </dl>
                    <p className="mt-1 text-xs text-slate-600">Last {NUMBER_DAYS} days, counted by Meta</p>
                  </>
                )}
                <p className="mt-4 break-words border-t border-slate-100 pt-3 text-sm text-slate-700"><b>{g.templates.length} {g.templates.length === 1 ? "template" : "templates"}:</b> {g.templates.map((t) => t.name).join(", ")}</p>
              </li>
            ))}
          </ul>
        )}
      {editing && groups && <Editor group={editing === "new" ? null : editing} groups={groups} onClose={() => setEditing(null)} onSaved={saved} />}
    </Shell>
  );
}
