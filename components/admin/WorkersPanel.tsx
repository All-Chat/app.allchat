"use client";

// Admin Panel → Workers: the workers of every category, adding more, and giving a user campaign
// workers of their own. AllChat admin only.

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";

type Category = { id: string; label: string; about: string; maxExtra: number; program: string; online: boolean; builtIn: number; busy: number; doneToday: number };
type Worker = { id: string; name: string; category: string; users: { id: string; name: string }[]; online: boolean; starting: boolean; currentCampaign: string };

const API = "/api/admin/send-workers";
const field = "w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20";

type Person = { id: string; name: string };

export default function WorkersPanel() {
  const [people, setPeople] = useState<Person[]>([]);
  /** The user whose workers are shown, and the one a new worker is for */
  const [userId, setUserId] = useState("");
  const [forId, setForId] = useState("");
  const [workers, setWorkers] = useState<Worker[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [cat, setCat] = useState("campaign");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [onlyThis, setOnlyThis] = useState(false);
  const [busy, setBusy] = useState("");
  const [confirmId, setConfirmId] = useState("");

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const d = await (await fetch(API, { cache: "no-store" })).json();
        if (stop) return;
        if (d.success) {
          setWorkers(d.workers);
          setCats(d.categories);
        }
        setError(d.success ? "" : d.message || "Could not load workers.");
      } catch {
        if (!stop) setError("Could not load workers. Check your internet.");
      }
    };
    load();
    fetch(`${API}?users=1`)
      .then((r) => r.json())
      .then((d) => !stop && d.success && setPeople(d.users))
      .catch(() => {});
    const timer = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  const send = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      const d = await (await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (!d.success) {
        toast.error(d.message || "Something went wrong.");
        return false;
      }
      setWorkers(d.workers);
      setCats(d.categories);
      toast.success(done);
      return true;
    } catch {
      toast.error("Could not reach the server.");
      return false;
    } finally {
      setBusy("");
      setConfirmId("");
    }
  };

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name || "this user";
  const userName = nameOf(userId);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const own = cat === "campaign" && onlyThis;
    const what = cats.find((c) => c.id === cat)?.label;
    if (await send("create", { action: "create", name, category: cat, ...(own ? { userId: forId } : {}) }, own ? `${name.trim()} created. It now works only for ${nameOf(forId)}.` : `${name.trim()} created. It works on: ${what}.`)) setName("");
  };

  if (!workers)
    return error ? (
      <p role="alert" className="text-sm text-red-600">{error}</p>
    ) : (
      <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" /> Loading workers…</p>
    );

  const senders = workers.filter((w) => w.category === "campaign");
  const pool = senders.filter((w) => !w.users.length).length;
  const chosen = cats.find((c) => c.id === cat);
  const mine = senders.filter((w) => w.users.some((u) => u.id === userId));
  const others = [...new Set(mine.flatMap((w) => w.users).filter((u) => u.id !== userId).map((u) => u.name))];

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <label htmlFor="assign-user" className="flex items-center gap-2 text-sm font-bold text-gray-900"><Send size={15} className="text-amber-600" /> Give a user their own campaign workers</label>
          <p className="mb-3 mt-0.5 text-xs text-slate-500">These workers send only this user&apos;s campaigns. Their team uses them too.</p>
          <select id="assign-user" value={userId} onChange={(e) => setUserId(e.target.value)} className={`${field} mb-3`}>
            <option value="">Choose a user…</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {userId && (
            <>
              {mine.length > 0 ? (
                <ul aria-label={`Workers of ${userName}`} className="mb-3 flex flex-wrap gap-2">
                  {mine.map((w) => (
                    <li key={w.id} className="flex max-w-full items-center gap-1 rounded-full bg-amber-50 py-1 pl-3 pr-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                      <span className="truncate">{w.name}</span>
                      <button
                        type="button"
                        disabled={!!busy}
                        aria-label={`Remove ${w.name} from ${userName}`}
                        onClick={() => send("assign", { action: "unassign", userId, workerId: w.id }, mine.length > 1 ? `${w.name} no longer works for ${userName}.` : `${userName} is back on the shared pool.`)}
                        className="rounded-full p-1.5 hover:bg-amber-200 disabled:opacity-50"
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600"><b>Now: shared pool.</b> Any free pool worker sends {userName}&apos;s next campaign.</p>
              )}
              <select
                id="assign-worker"
                aria-label={`Add a worker for ${userName}`}
                value=""
                disabled={!!busy || mine.length === senders.length}
                onChange={(e) => {
                  const w = senders.find((x) => x.id === e.target.value);
                  if (w) send("assign", { action: "assign", userId, workerId: w.id }, `${w.name} now works for ${userName}.`);
                }}
                className={field}
              >
                <option value="">{!senders.length ? "No campaign workers added yet. Create one first." : mine.length === senders.length ? "All campaign workers are added" : mine.length ? "Add another worker…" : "Choose a worker…"}</option>
                {senders.filter((w) => !mine.includes(w)).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}{w.users.length ? ` (used by ${w.users.map((u) => u.name).join(", ")})` : " (in the shared pool)"}
                  </option>
                ))}
              </select>
              {mine.length > 0 && (
                <p className="mt-2 text-xs text-slate-500">
                  {mine.length === 1 ? "This worker sends" : `These ${mine.length} workers send`} {userName}&apos;s campaigns. If {mine.length === 1 ? "it is" : "all are"} busy, a free pool worker takes the next one. Up to 4 workers can share one campaign.
                </p>
              )}
              {others.length > 0 && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
                  <AlertTriangle size={14} className="mt-px shrink-0" /> Shared with {others.join(", ")}. It may be busy with their campaigns.
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">If a campaign is already sending, the change starts from the next one.</p>
            </>
          )}
        </div>

        <form onSubmit={create} className="rounded-xl border border-slate-200 bg-white p-5">
          <label htmlFor="worker-name" className="flex items-center gap-2 text-sm font-bold text-gray-900"><Plus size={15} className="text-emerald-600" /> Create a new worker</label>
          <p className="mb-3 mt-0.5 text-xs text-slate-500">Choose its work, then give it a name.</p>
          <label htmlFor="worker-category" className="mb-1 block text-xs font-semibold text-slate-600">What does it do?</label>
          <select id="worker-category" value={cat} onChange={(e) => setCat(e.target.value)} className={field}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <p className="mb-3 mt-1 text-xs text-slate-500">{chosen?.about}.</p>
          <div className="flex gap-2">
            <input id="worker-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Name, like Worker 1" className={field} />
            <button type="submit" disabled={!!busy || name.trim().length < 2 || (cat === "campaign" && onlyThis && !forId)} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">
              {busy === "create" && <Loader2 size={14} className="animate-spin" />} Create
            </button>
          </div>
          {cat === "campaign" && (
            <fieldset className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-800">
              <legend className="sr-only">Who is it for?</legend>
              <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="worker-for" checked={!onlyThis} onChange={() => setOnlyThis(false)} className="accent-emerald-600" /> Everyone (shared pool)</label>
              <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="worker-for" checked={onlyThis} onChange={() => setOnlyThis(true)} className="accent-emerald-600" /> Only one user</label>
            </fieldset>
          )}
          {cat === "campaign" && onlyThis && (
            <select aria-label="Which user is it for?" value={forId} onChange={(e) => setForId(e.target.value)} className={`${field} mt-2`}>
              <option value="">Choose a user…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <p className="mt-2 text-xs text-slate-500">
            {cat === "campaign" ? (
              <>
                <b>Do I need to add more?</b> {chosen?.builtIn === 1 ? "1 worker is" : `${chosen?.builtIn ?? 3} workers are`} already sending campaigns. For up to 10 users you don&apos;t need to add any. For 25 users add 2, for 50 users add 6, for 100 users add 12. Add 1 or 2 at a time.
              </>
            ) : (
              <>
                <b>Do I need to add more?</b> {chosen?.builtIn === 1 ? "1 worker is already doing this job." : `${chosen?.builtIn ?? 1} workers are already doing this job.`} You don&apos;t need to add more. If this work is often late, add 1 more (you can add up to {chosen?.maxExtra}). It helps all users.
              </>
            )}
          </p>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3">
          <p className="text-sm font-bold text-gray-900">All workers, by the work they do</p>
          <p className="text-xs text-slate-500">
            Built-in workers always run and work for everyone. The next free campaign worker takes the next campaign, whoever it belongs to. If nothing is waiting, free workers help with a big or slow campaign. Campaigns that can send at the same time in the shared pool: {pool + (cats.find((c) => c.id === "campaign")?.builtIn || 0)}.
          </p>
        </div>
        {cats.map((c) => {
          const added = workers.filter((w) => w.category === c.id);
          return (
            <section key={c.id} aria-label={c.label} className="border-b border-slate-100 px-5 py-3 last:border-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <div className="min-w-0 flex-1 basis-60">
                  <h4 className="text-sm font-bold text-gray-900">{c.label}</h4>
                  <p className="text-xs text-slate-500">{c.about} <span className="text-slate-400">· runs in {c.program}</span></p>
                </div>
                <p className="text-xs text-slate-600">
                  <b className="text-gray-900">{c.builtIn + added.length}</b> {c.builtIn + added.length === 1 ? "worker" : "workers"} ({c.builtIn} built in{added.length ? `, ${added.length} added` : ""})
                </p>
                <Status tone={!c.online ? "red" : c.busy ? "blue" : "green"}>{!c.online ? "Not running" : c.busy ? "Working" : "Ready"}</Status>
                <button
                  type="button"
                  aria-label={`Add a ${c.label} worker`}
                  onClick={() => {
                    setCat(c.id);
                    const input = document.getElementById("worker-name");
                    input?.scrollIntoView({ block: "center", behavior: "smooth" });
                    input?.focus({ preventScroll: true });
                  }}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus size={13} /> Add
                </button>
              </div>
              {!c.online && (
                <p className="mt-1.5 text-xs text-red-700">
                  {c.program} is stopped on the server. Restart it with PM2.{c.id === "campaign" ? " Campaigns wait until then." : " Until then the website does this work itself, so it can be slower."}
                </p>
              )}
              {added.map((w) => (
                <div key={w.id} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-900">{w.name}</p>
                    {c.id === "campaign" && <p className="truncate text-xs text-slate-500">{w.users.length ? `Only for ${w.users.map((u) => u.name).join(", ")}` : "Shared pool: helps everyone"}</p>}
                  </div>
                  <Status tone={w.currentCampaign ? "blue" : w.online ? "green" : w.starting ? "grey" : "red"}>
                    {w.currentCampaign ? (c.id === "campaign" ? `Sending: ${w.currentCampaign}` : "Working") : w.online ? "Ready" : w.starting ? "Starting…" : "Not running"}
                  </Status>
                  {confirmId === w.id ? (
                    <span className="flex items-center gap-2 text-xs">
                      <span className="text-slate-600">{w.users.length ? "Its users lose this worker." : "Delete it?"}</span>
                      <button type="button" disabled={!!busy} onClick={() => send("delete", { action: "delete", workerId: w.id }, `${w.name} deleted.`)} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700 disabled:opacity-50">Delete</button>
                      <button type="button" onClick={() => setConfirmId("")} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-white">Keep</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmId(w.id)} aria-label={`Delete ${w.name}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const TONES = { blue: "bg-blue-50 text-blue-700", green: "bg-emerald-50 text-emerald-700", grey: "bg-slate-200 text-slate-600", red: "bg-red-50 text-red-700" };

function Status({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`max-w-full truncate rounded-full px-2.5 py-1 text-[11px] font-bold ${TONES[tone]}`}>{children}</span>;
}
