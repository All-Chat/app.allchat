"use client";

/** Admin Panel → Number Setup: take a number that a customer shared with our business, and give it to a user. */
import { useEffect, useState } from "react";
import { ChevronDown, Loader2, PhoneIncoming, Search } from "lucide-react";
import PasswordInput from "@/components/ui/PasswordInput";
import type { FoundNumber } from "@/lib/number-move";

const input = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
const button = "inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50";

async function post(body: object) {
  const r = await fetch("/api/admin/number-setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!d.success) throw new Error(d.message || "Something went wrong. Try again.");
  return d;
}

export default function BringNumber({ onDone }: { onDone: (phone: string) => void }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [businessId, setBusinessId] = useState("");
  const [found, setFound] = useState<FoundNumber[] | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<FoundNumber | null>(null);
  const [kind, setKind] = useState<"new" | "old">("new");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [users, setUsers] = useState<{ _id: string; name: string }[]>([]);
  const [userId, setUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open || kind !== "old" || users.length) return;
    fetch("/api/admin/billing", { cache: "no-store" }).then((r) => r.json()).then((d) => setUsers(d.users || [])).catch(() => {});
  }, [open, kind, users.length]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try { await fn(); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const find = () => run(async () => {
    setPick(null);
    setFound((await post({ action: "find", token, businessId })).found);
  });
  const give = () => run(async () => {
    if (!pick) return;
    const d = await post({ action: "assign", token, businessId, wabaId: pick.wabaId, phoneNumberId: pick.phoneNumberId, ...(kind === "new" ? { name, password } : { userId }) });
    setNote({ ok: true, text: `${pick.phone} is now in the account of ${d.userName}. Last step: open it in the list below and press "Do all steps".` });
    setFound(null); setPick(null); setToken(""); setName(""); setPassword(""); setUserId("");
    onDone(pick.phone);
  });

  const text = q.trim().toLowerCase(), digits = text.replace(/\D/g, "");
  const list = (found || []).filter((n) => !text || [n.phone, n.name, n.wabaName].some((v) => v.toLowerCase().includes(text)) || (digits && n.phone.replace(/\D/g, "").includes(digits)));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left sm:px-5">
        <PhoneIncoming size={20} className="shrink-0 text-emerald-600" />
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-slate-900">Bring a number from another provider</span>
          <span className="block text-xs text-slate-500">Find it with the access token and Business ID, and give it to a new or existing user.</span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
          <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">First the customer shares the number with us</p>
            <p className="mt-1">Meta stopped the old move between providers in 2026. Now the number stays with the customer and they share it. It keeps working all the time.</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Send your Business ID to the customer. You see it in Meta Business Suite → Settings → Business info.</li>
              <li>The customer opens Meta Business Suite → Settings → Accounts → WhatsApp accounts, chooses the account and shares it with that Business ID as a partner, with full control. If Meta also shows a Messaging account for the number, they share that too.</li>
              <li>In your Meta business, give the WhatsApp account to the system user that made your access token.</li>
              <li>Come back here and search.</li>
            </ol>
            <p className="mt-2 text-xs text-slate-500">You can also ask from your side: Meta Business Suite → Settings → Accounts → WhatsApp accounts → Add → request. Meta allows this only on its own page. Templates don&apos;t come along, so make them again in AllChat.</p>
          </div>

          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void find(); }}>
            <label className="block text-xs font-medium text-slate-600">
              Access token
              <PasswordInput className={input} autoComplete="new-password" value={token} onChange={(e) => setToken(e.target.value)} />
              <span className="mt-1 block font-normal text-slate-500">Of a system user, made with the AllChat Meta app.</span>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Your Business ID
              <input className={input} inputMode="numeric" autoComplete="off" value={businessId} onChange={(e) => setBusinessId(e.target.value.replace(/\D/g, ""))} />
            </label>
            <div className="sm:col-span-2">
              <button className={button} disabled={busy || !token || !businessId}>{busy && !pick ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} Find numbers</button>
            </div>
          </form>

          {found && !found.length && <p className="text-sm text-amber-700">No number found. The customer has not shared one yet, or your system user has no access to it.</p>}
          {!!found?.length && (
            <div className="space-y-2">
              <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number or name" aria-label="Search found numbers" />
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {list.map((n) => (
                  <label key={`${n.wabaId}-${n.phoneNumberId}`} className={`flex items-center gap-3 p-3 text-sm ${n.userName ? "opacity-60" : "cursor-pointer hover:bg-slate-50"}`}>
                    <input type="radio" name="bring" className="accent-emerald-600" disabled={!!n.userName} checked={pick?.phoneNumberId === n.phoneNumberId} onChange={() => setPick(n)} />
                    <span className="min-w-0 flex-1"><b>{n.phone}</b> {n.name}<span className="block truncate text-xs text-slate-500">{n.wabaName}{n.userName ? ` · already with ${n.userName}` : ""}</span></span>
                  </label>
                ))}
                {!list.length && <p className="p-3 text-sm text-slate-500">No number matches.</p>}
              </div>
            </div>
          )}

          {pick && (
            <form className="space-y-3 rounded-xl border border-slate-200 p-4" onSubmit={(e) => { e.preventDefault(); void give(); }}>
              <p className="text-sm font-semibold text-slate-900">Who gets {pick.phone}?</p>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" className="accent-emerald-600" checked={kind === "new"} onChange={() => setKind("new")} /> Create a new user</label>
                <label className="flex items-center gap-2"><input type="radio" className="accent-emerald-600" checked={kind === "old"} onChange={() => setKind("old")} /> An existing user</label>
              </div>
              {kind === "new" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-slate-600">Username<input className={input} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
                  <label className="block text-xs font-medium text-slate-600">Password<PasswordInput className={input} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
                </div>
              ) : (
                <label className="block text-xs font-medium text-slate-600">
                  User
                  <select className={input} value={userId} onChange={(e) => setUserId(e.target.value)}>
                    <option value="">Choose</option>
                    {users.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}
                  </select>
                </label>
              )}
              <button className={button} disabled={busy || (kind === "new" ? !name.trim() || !password : !userId)}>{busy && <Loader2 size={16} className="animate-spin" />} {kind === "new" ? "Create user and add number" : "Add number"}</button>
            </form>
          )}
          {note && <p role="status" className={`rounded-xl p-3 text-sm ${note.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{note.text}</p>}
        </div>
      )}
    </section>
  );
}
