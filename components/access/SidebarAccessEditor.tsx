"use client";

/**
 * Show / Disable / Hide for every sidebar section and link. Used by the admin panel
 * (any user) and by tenants on the Users page (their own sub-users).
 * Keys: a link's href ("/tags") or a whole section ("category:Sheets").
 */
import { EyeOff, Lock, RotateCcw } from "lucide-react";
import { topLinks, categories, bottomLinks } from "@/components/navConfig";

export type SidebarMode = "show" | "disable" | "hide";
export type SidebarLists = { disabled: string[]; removed: string[] };

export const SIDEBAR_SECTIONS = [
  { title: "Top Links", category: null as string | null, links: topLinks.map((l) => ({ name: l.name, href: l.href })) },
  ...categories.map((c) => ({ title: c.title, category: c.title as string | null, links: c.items.map((l) => ({ name: l.name, href: l.href })) })),
  { title: "Bottom Links", category: null as string | null, links: bottomLinks.map((l) => ({ name: l.name, href: l.href })) },
];

export function sidebarModeOf(key: string, lists: SidebarLists): SidebarMode {
  if (lists.removed.includes(key)) return "hide";
  if (lists.disabled.includes(key)) return "disable";
  return "show";
}

export function SidebarModePicker({ mode, onChange, disabledModes = [] }: { mode: SidebarMode; onChange: (m: SidebarMode) => void; disabledModes?: SidebarMode[] }) {
  const opts: { value: SidebarMode; label: string; title: string; active: string }[] = [
    { value: "show", label: "Show", title: "Visible and usable", active: "bg-emerald-500 text-white" },
    { value: "disable", label: "Disable", title: "Visible but greyed out and locked", active: "bg-amber-500 text-white" },
    { value: "hide", label: "Hide", title: "Removed from the sidebar", active: "bg-red-500 text-white" },
  ];
  return (
    <div role="radiogroup" className="inline-flex shrink-0 rounded-md border border-slate-200 bg-white p-0.5">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={mode === o.value}
          title={o.title}
          disabled={disabledModes.includes(o.value)}
          onClick={() => onChange(o.value)}
          className={`px-1.5 py-0.5 text-[10px] font-bold rounded transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${mode === o.value ? o.active : "text-slate-500 hover:bg-slate-100"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * @param value   the lists being edited
 * @param locked  restrictions set by someone else (e.g. the admin): shown, but can't be loosened here
 */
export default function SidebarAccessEditor({
  value,
  onChange,
  locked,
  lockedLabel = "Set by admin",
  maxHeight = "max-h-[460px]",
}: {
  value: SidebarLists;
  onChange: (next: SidebarLists) => void;
  locked?: SidebarLists;
  lockedLabel?: string;
  maxHeight?: string;
}) {
  const lock = locked || { disabled: [], removed: [] };
  const setMode = (key: string, mode: SidebarMode) => {
    const disabled = value.disabled.filter((l) => l !== key);
    const removed = value.removed.filter((l) => l !== key);
    if (mode === "disable") disabled.push(key);
    if (mode === "hide") removed.push(key);
    onChange({ disabled, removed });
  };
  // A locked key can only be made stricter
  const lockedMode = (key: string): SidebarMode => sidebarModeOf(key, lock);
  const blockedModes = (key: string): SidebarMode[] => {
    const m = lockedMode(key);
    return m === "hide" ? ["show", "disable"] : m === "disable" ? ["show"] : [];
  };
  const effective = (key: string): SidebarMode => {
    const mine = sidebarModeOf(key, value);
    const theirs = lockedMode(key);
    const rank = { show: 0, disable: 1, hide: 2 };
    return rank[theirs] > rank[mine] ? theirs : mine;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 font-semibold text-amber-700"><Lock size={11} /> {value.disabled.length} disabled</span>
        <span className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 font-semibold text-red-600"><EyeOff size={11} /> {value.removed.length} hidden</span>
        {(value.disabled.length > 0 || value.removed.length > 0) && (
          <button type="button" onClick={() => onChange({ disabled: [], removed: [] })} className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 font-semibold text-slate-600 hover:bg-slate-50">
            <RotateCcw size={11} /> Show all
          </button>
        )}
      </div>

      <div className={`space-y-3 overflow-y-auto pr-1 ${maxHeight}`}>
        {SIDEBAR_SECTIONS.map((section) => {
          const catKey = section.category ? `category:${section.category}` : null;
          const catMode = catKey ? effective(catKey) : "show";
          return (
            <div key={section.title} className={`rounded-xl border bg-white p-3 ${catMode === "hide" ? "border-red-200" : catMode === "disable" ? "border-amber-200" : "border-slate-200"}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">{section.title}</p>
                {catKey && (
                  <div className="flex items-center gap-2">
                    {lockedMode(catKey) !== "show" && <span className="text-[10px] font-semibold text-slate-400">{lockedLabel}</span>}
                    <span className="text-[10px] font-semibold text-slate-400">Whole section</span>
                    <SidebarModePicker mode={catMode} onChange={(m) => setMode(catKey, m)} disabledModes={blockedModes(catKey)} />
                  </div>
                )}
              </div>
              <div className={`grid grid-cols-1 gap-2 border-l-2 border-slate-100 pl-2 sm:grid-cols-2 ${catMode !== "show" ? "opacity-50" : ""}`}>
                {section.links.map((link) => {
                  const mode = effective(link.href);
                  const isLocked = lockedMode(link.href) !== "show";
                  return (
                    <div key={link.href} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2">
                      <span className={`truncate text-xs ${mode === "show" ? "text-slate-600" : mode === "disable" ? "text-amber-700" : "text-red-500 line-through"}`} title={isLocked ? `${link.href} · ${lockedLabel}` : link.href}>
                        {link.name}
                        {isLocked && <Lock size={9} className="ml-1 inline text-slate-400" />}
                      </span>
                      <SidebarModePicker mode={mode} onChange={(m) => setMode(link.href, m)} disabledModes={blockedModes(link.href)} />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
