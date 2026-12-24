"use client";

/** "Switch dashboard" in the top-right menu: every account you may open, as a tree with search. */
import { useMemo, useState } from "react";
import { ArrowLeftRight, Check, ChevronRight, Loader2, Search } from "lucide-react";
import { namesAbove, toTree, visibleRows } from "@/lib/tree";

export type Account = { id: string; name: string; main: boolean; suspended: boolean; numbers: number; under: string | null };
const idOf = (a: Account) => a.id;
const underOf = (a: Account) => a.under;

export default function DashboardSwitcher({ accounts, currentId, switchingTo, onSwitch }: { accounts: Account[]; currentId: string; switchingTo: string | null; onSwitch: (id: string) => void }) {
  const [q, setQ] = useState("");
  // Open at the start: your own account and everything above the dashboard you are in
  const [open, setOpen] = useState<string[]>(() => {
    const list: string[] = accounts.filter((a) => a.main).map(idOf);
    let up = accounts.find((a) => a.id === currentId)?.under;
    for (let i = 0; up && i < 100; i++) {
      list.push(up);
      up = accounts.find((a) => a.id === up)?.under;
    }
    return list;
  });
  const tree = useMemo(() => toTree(accounts, idOf, underOf), [accounts]);
  const text = q.trim().toLowerCase();
  const found = text ? accounts.filter((a) => a.name.toLowerCase().includes(text)) : [];

  const row = (a: Account, depth: number, below: number) => {
    const active = a.id === currentId;
    const isOpen = open.includes(a.id);
    const above = text ? namesAbove(accounts, a, idOf, underOf, (x) => x.name) : [];
    const details = [a.main ? "Your account" : "", a.suspended ? "Suspended" : "", above.length ? `Under ${above.join(" → ")}` : "", !a.main && !text && a.numbers ? `${a.numbers} number${a.numbers === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
    return (
      <div key={a.id} className={`flex items-center rounded-xl ${active ? "bg-emerald-50" : "hover:bg-slate-50"}`} style={{ paddingLeft: Math.min(depth, 6) * 14 }}>
        {below > 0 && !text ? (
          <button type="button" onClick={() => setOpen((l) => (isOpen ? l.filter((x) => x !== a.id) : [...l, a.id]))} aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} users below ${a.name}`} className="flex h-9 w-6 shrink-0 items-center justify-center text-slate-400 hover:text-slate-700">
            <ChevronRight className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`} />
          </button>
        ) : (
          <span className="w-6 shrink-0" />
        )}
        <button
          type="button"
          onClick={() => onSwitch(a.id)}
          disabled={a.suspended || !!switchingTo}
          title={a.suspended ? "This account is suspended" : a.name}
          aria-current={active ? "true" : undefined}
          className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 pr-2 text-left disabled:opacity-50"
        >
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${a.main ? "bg-slate-800 text-white" : a.suspended ? "bg-red-100 text-red-700" : "bg-sky-100 text-sky-700"}`}>{a.name.slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm font-medium ${active ? "text-emerald-800" : "text-slate-800"}`}>{a.name}</span>
            {details && <span className="block truncate text-[11px] text-slate-500">{details}</span>}
          </span>
          {switchingTo === a.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-500" /> : active ? <Check className="h-4 w-4 shrink-0 text-emerald-600" /> : below > 0 && !text ? <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600" title={`${below} user${below === 1 ? "" : "s"} under ${a.name}`}>{below}</span> : null}
        </button>
      </div>
    );
  };

  return (
    <div className="mb-1 border-b border-slate-100 pb-1.5">
      <p className="flex items-center gap-1.5 px-3 pb-1.5 pt-1 text-xs font-semibold text-slate-500"><ArrowLeftRight className="h-3.5 w-3.5" /> Switch dashboard</p>
      {accounts.length > 6 && (
        <div className="relative mx-1.5 mb-1.5">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a user" aria-label="Find a user" className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2 text-sm outline-none focus:border-emerald-400 focus:bg-white" />
        </div>
      )}
      <div className="max-h-72 space-y-0.5 overflow-y-auto">
        {text ? (found.length ? found.map((a) => row(a, 0, 0)) : <p className="px-3 py-4 text-center text-sm text-slate-500">No user found</p>) : visibleRows(tree, (id) => open.includes(id)).map((n) => row(n.item, n.depth, n.below))}
      </div>
    </div>
  );
}
