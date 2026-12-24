"use client";

/** Admin Panel: choose what to delete with a user, and bring deleted users back with the same id. AllChat admin only. */
import { useCallback, useEffect, useState } from "react";
import { Database, Loader2, RotateCcw, Trash2, UserX, X } from "lucide-react";
import { toast } from "react-toastify";
import type { DeletedRow } from "@/lib/user-deletion";
import PasswordInput from "@/components/ui/PasswordInput";

const field = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";

async function call(url: string, init?: RequestInit) {
  const r = await fetch(url, { cache: "no-store", ...init });
  const d = await r.json().catch(() => ({}));
  if (!d.success) throw new Error(d.message || "Something went wrong. Try again.");
  return d;
}
const post = (body: Record<string, unknown>) => call("/api/admin/deleted-users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function Window({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={title} className={`relative max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-xl ${wide ? "max-w-2xl" : "max-w-lg"}`}>
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={20} /></button>
        <h2 className="pr-8 text-xl font-bold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function DeleteUserDialog({ user, onClose, onDeleted }: { user: { _id: string; name: string }; onClose: () => void; onDeleted: () => void }) {
  const [all, setAll] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      const q = new URLSearchParams({ userId: user._id, ...(all ? { data: "all", confirm: typed } : {}) });
      const d = await call(`/api/admin/billing?${q}`, { method: "DELETE" });
      toast.success(d.message);
      onDeleted();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const choice = (value: boolean, Icon: typeof UserX, title: string, text: string) => (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${all === value ? (value ? "border-red-400 bg-red-50" : "border-emerald-400 bg-emerald-50") : "border-slate-200 hover:bg-slate-50"}`}>
      <input type="radio" name="delete-what" checked={all === value} onChange={() => setAll(value)} className={`mt-1 h-4 w-4 ${value ? "accent-red-600" : "accent-emerald-600"}`} />
      <Icon size={20} className={`mt-0.5 shrink-0 ${value ? "text-red-600" : "text-emerald-600"}`} />
      <span>
        <span className="block text-sm font-bold text-slate-900">{title}</span>
        <span className="mt-0.5 block text-xs text-slate-600">{text}</span>
      </span>
    </label>
  );

  return (
    <Window title={`Delete ${user.name}?`} onClose={onClose}>
      <div className="mt-4 space-y-3">
        {choice(false, UserX, "Only the user", "They can't log in any more. Templates, campaigns, chats and all other data stay. You can bring the user back later with the same user ID.")}
        {choice(true, Database, "The user and all their data", "Removes templates, campaigns, reports, contacts, chats, transactions and everything else from AllChat. Templates at Meta are not touched. This can't be undone.")}
      </div>
      {all && (
        <label className="mt-4 block text-sm text-slate-700">
          Type <b>{user.name}</b> to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={field} />
        </label>
      )}
      <p className="mt-3 text-xs text-slate-500">Running and scheduled campaigns stop.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
        <button onClick={remove} disabled={busy || (all && typed !== user.name)} className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} {all ? "Delete user and all data" : "Delete only the user"}
        </button>
      </div>
    </Window>
  );
}

export function DeletedUsersDialog({ onClose, onRestored }: { onClose: () => void; onRestored: () => void }) {
  const [rows, setRows] = useState<DeletedRow[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ id: string; what: "restore" | "wipe" } | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      call("/api/admin/deleted-users")
        .then((d) => setRows(d.users))
        .catch((e) => setError(e.message)),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);
  const running = !!rows?.some((r) => r.wipe === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [running, load]);

  const start = (r: DeletedRow, what: "restore" | "wipe") => {
    setError("");
    setName(r.name);
    setPassword("");
    setTyped("");
    setOpen({ id: r.userId, what });
  };
  const send = async (body: Record<string, unknown>, restored: boolean) => {
    setBusy(true);
    setError("");
    try {
      const d = await post(body);
      toast.success(d.message, { autoClose: 8000 });
      setOpen(null);
      if (restored) onRestored();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Window title="Deleted users" onClose={onClose} wide>
      <p className="mt-1 text-sm text-slate-500">Bring a user back with the same user ID. All their old data belongs to them again.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!rows ? (
        !error && <div className="flex justify-center py-10"><Loader2 className="animate-spin text-slate-400" /></div>
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">No deleted users to bring back.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((r) => (
            <li key={r.userId} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">{r.name || "Unknown name"}</p>
                  <p className="break-all text-xs text-slate-500">
                    ID {r.userId} · {new Date(r.deletedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    {r.deletedBy && ` · by ${r.deletedBy}`}
                  </p>
                  {!r.complete && <p className="mt-0.5 text-xs text-amber-700">Older deletion: balance, plan and numbers must be set again.</p>}
                  {r.wipe === "failed" && <p className="mt-0.5 text-xs text-red-600">Removing the data did not finish: {r.wipeError}</p>}
                </div>
                {r.wipe === "running" ? (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"><Loader2 size={14} className="animate-spin" /> Removing data…</span>
                ) : (
                  <div className="flex gap-2">
                    {r.complete && <button onClick={() => start(r, "wipe")} className="rounded-lg px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50">{r.wipe === "failed" ? "Try again" : "Delete data too"}</button>}
                    {!r.wipe && <button onClick={() => start(r, "restore")} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"><RotateCcw size={13} /> Bring back</button>}
                  </div>
                )}
              </div>

              {open?.id === r.userId && open.what === "restore" && (
                <form onSubmit={(e) => { e.preventDefault(); void send({ action: "restore", userId: r.userId, name, password }, true); }} className="mt-4 rounded-xl bg-slate-50 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-600">Username<input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" className={field} /></label>
                    <label className="text-xs font-semibold text-slate-600">New password<PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" className={field} /></label>
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={() => setOpen(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200">Cancel</button>
                    <button type="submit" disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{busy && <Loader2 size={13} className="animate-spin" />} Create user with same ID</button>
                  </div>
                </form>
              )}
              {open?.id === r.userId && open.what === "wipe" && (
                <form onSubmit={(e) => { e.preventDefault(); void send({ action: "wipe", userId: r.userId, confirm: typed }, false); }} className="mt-4 rounded-xl bg-red-50 p-4">
                  <label className="text-xs text-slate-700">This removes all their data from AllChat and can&apos;t be undone. Type <b>{r.name}</b> to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={field} /></label>
                  <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={() => setOpen(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-red-100">Cancel</button>
                    <button type="submit" disabled={busy || typed !== r.name} className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50">{busy && <Loader2 size={13} className="animate-spin" />} Delete all data</button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </Window>
  );
}
