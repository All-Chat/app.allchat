"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { AccountAvatar, PlatformIcon, SocialAccount, accountLabel, input } from "./MetaUI";

/**
 * Dropdown to tick one or more Facebook Pages / Instagram accounts.
 * When the list has both, they are shown in two groups.
 * `filter`: nothing ticked means "all accounts" (used to filter a list).
 */
export default function AccountPicker({
  label,
  accounts,
  value,
  onChange,
  placeholder,
  filter,
}: {
  label: string;
  accounts: SocialAccount[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
  filter?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const chosen = accounts.filter((a) => value.includes(a.id));
  const term = q.trim().toLowerCase();
  const shown = accounts.filter((a) => !term || `${a.name} ${a.username || ""}`.toLowerCase().includes(term));
  const groups = (["facebook", "instagram"] as const).map((p) => ({ p, list: shown.filter((a) => a.platform === p) })).filter((g) => g.list.length);
  const mixed = new Set(accounts.map((a) => a.platform)).size > 1;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div ref={box} className={`relative ${open ? "z-30" : ""}`}>
      <button
        ref={trigger}
        type="button"
        aria-label={`${label}: ${chosen.length ? chosen.map(accountLabel).join(", ") : placeholder}`}
        aria-expanded={open}
        onClick={() => {
          setQ("");
          setOpen((v) => !v);
        }}
        className={`${input} flex min-h-[46px] items-center gap-2.5 !py-1.5 text-left`}
      >
        {chosen.length > 0 && (
          <span className="flex shrink-0 -space-x-2">
            {chosen.slice(0, 3).map((a) => (
              <AccountAvatar key={a.id} account={a} size={28} />
            ))}
          </span>
        )}
        <span className={`min-w-0 flex-1 truncate ${chosen.length ? "font-semibold" : filter ? "" : "text-slate-400"}`}>
          {chosen.length === 0 ? placeholder : chosen.length === 1 ? accountLabel(chosen[0]) : `${chosen.length} accounts selected`}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-full min-w-[260px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {accounts.length > 6 && (
            <div className="relative border-b border-slate-100 p-2">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search accounts…" aria-label="Search accounts" className="w-full rounded-lg bg-slate-50 py-2 pl-8 pr-3 text-sm focus:outline-none" />
            </div>
          )}
          <div className="max-h-72 overflow-y-auto py-1">
            {groups.length === 0 && <p className="px-3 py-3 text-xs text-slate-500">No account with that name.</p>}
            {groups.map(({ p, list }) => (
              <div key={p}>
                {mixed && (
                  <p className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-xs font-semibold text-slate-500">
                    <PlatformIcon platform={p} className="h-3.5 w-3.5" /> {p === "facebook" ? "Facebook Pages" : "Instagram accounts"}
                  </p>
                )}
                {list.map((a) => {
                  const on = value.includes(a.id);
                  return (
                    <button key={a.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(a.id)} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-slate-50 ${on ? "bg-emerald-50/60" : ""}`}>
                      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white"}`}>
                        {on && <Check className="h-3 w-3" />}
                      </span>
                      <AccountAvatar account={a} size={28} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{accountLabel(a)}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5 text-xs font-semibold">
            {filter ? (
              <button type="button" disabled={!value.length} onClick={() => onChange([])} className="rounded-lg px-2 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                Show all accounts
              </button>
            ) : (
              <button type="button" onClick={() => onChange(chosen.length === accounts.length ? [] : accounts.map((a) => a.id))} className="rounded-lg px-2 py-1.5 text-slate-600 hover:bg-slate-100">
                {chosen.length === accounts.length ? "Clear" : "Select all"}
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-emerald-700 hover:bg-emerald-50">
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
