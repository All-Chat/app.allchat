"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft, ArrowUp, ArrowDown, LogOut, Clock, Lock } from "lucide-react";
import { signOut } from "next-auth/react";
import { allNavLinks } from "./navConfig";
import { useHiddenLinks, isLinkDisabled } from "./useHiddenLinks";

type Item = {
  id: string;
  name: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
  disabled?: boolean;
};

const RECENT_KEY = "ac:recent-pages";

export function pushRecent(href: string) {
  try {
    const prev: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    const next = [href, ...prev.filter((h) => h !== href)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { hiddenLinks, removedLinks } = useHiddenLinks(open ? "open" : "closed");

  useEffect(() => {
    if (open) {
      setQ("");
      setActive(0);
      try {
        setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"));
      } catch {}
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => {
      router.push(href);
      onClose();
    };
    const pages: Item[] = allNavLinks.filter((l) => !isLinkDisabled(removedLinks, l.href, l.category)).map((l) => {
      const disabled = isLinkDisabled(hiddenLinks, l.href, l.category);
      return {
        id: l.href,
        name: l.name,
        group: l.category || "Pages",
        icon: l.icon,
        disabled,
        run: disabled ? () => {} : go(l.href),
      };
    });
    const actions: Item[] = [
      {
        id: "logout",
        name: "Log out",
        group: "Actions",
        icon: LogOut,
        run: async () => {
          onClose();
          await signOut({ redirect: false });
          router.push("/");
        },
      },
    ];
    const term = q.trim().toLowerCase();
    if (!term) {
      const recentItems = recent
        .map((h) => pages.find((p) => p.id === h))
        .filter(Boolean)
        .map((p) => ({ ...(p as Item), id: "recent:" + p!.id, group: "Recent", icon: Clock }));
      return [...recentItems, ...pages, ...actions];
    }
    return [...pages, ...actions].filter(
      (i) => i.name.toLowerCase().includes(term) || i.group.toLowerCase().includes(term)
    );
  }, [q, recent, router, onClose, hiddenLinks, removedLinks]);

  useEffect(() => {
    if (active >= items.length) setActive(0);
  }, [items, active]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const groups: Record<string, { item: Item; idx: number }[]> = {};
  items.forEach((item, idx) => {
    (groups[item.group] ||= []).push({ item, idx });
  });

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm ac-animate-fade-in" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ac-animate-scale-in">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(items.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                items[active]?.run();
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
            placeholder="Search pages and actions…"
            className="w-full border-0 bg-transparent py-4 text-sm text-slate-900 placeholder:text-slate-400 !shadow-none focus:!ring-0"
          />
          <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">ESC</kbd>
        </div>
        <div ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No results for “{q}”</p>}
          {Object.entries(groups).map(([group, rows]) => (
            <div key={group} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{group}</p>
              {rows.map(({ item, idx }) => (
                <button
                  key={item.id}
                  data-idx={idx}
                  onMouseEnter={() => setActive(idx)}
                  onClick={item.run}
                  disabled={item.disabled}
                  title={item.disabled ? "Disabled by your admin" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${
                    item.disabled
                      ? "cursor-not-allowed text-slate-400 opacity-60"
                      : idx === active
                        ? "bg-emerald-50 text-emerald-800"
                        : "text-slate-700"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                      idx === active ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                  </span>
                  <span className="flex-1 font-medium">{item.name}</span>
                  {item.disabled ? (
                    <Lock className="h-3.5 w-3.5 text-slate-300" />
                  ) : (
                    idx === active && <CornerDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <ArrowUp className="h-3 w-3" />
            <ArrowDown className="h-3 w-3" /> navigate
          </span>
          <span className="flex items-center gap-1">
            <CornerDownLeft className="h-3 w-3" /> open
          </span>
          <span className="ml-auto">
            <kbd className="font-semibold">Ctrl</kbd> + <kbd className="font-semibold">K</kbd> anytime
          </span>
        </div>
      </div>
    </div>
  );
}
