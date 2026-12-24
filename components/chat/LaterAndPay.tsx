"use client";

/** Live Chat: send a message later, and ask for a payment. */
import Link from "next/link";
import { useState } from "react";
import { Clock3, IndianRupee, Loader2, X } from "lucide-react";
import { toast } from "react-toastify";
import { call, type ChatContext } from "@/components/chat/ChatTools";
import { fillName } from "@/components/chat/fill";

type Target = { phone: string; number: string };
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const when = (d: string | Date) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const field = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 focus:border-emerald-400 focus:outline-none";
/** What a datetime-local box shows for this moment, in the user's own time */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function Box({ title, sub, onClose, children }: { title: string; sub: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500">{sub}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const main = "mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:bg-gray-300";

export function SendLaterModal({ phone, number, name, text: first, windowEndsAt, onClose, onSaved }: Target & { name: string; text: string; windowEndsAt: string | null; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(() => fillName(first, name));
  const [at, setAt] = useState(() => local(new Date(Date.now() + 3600_000)));
  const [busy, setBusy] = useState(false);
  const quick: [string, () => Date][] = [
    ["In 1 hour", () => new Date(Date.now() + 3600_000)],
    ["In 3 hours", () => new Date(Date.now() + 3 * 3600_000)],
    ["Tomorrow 10 AM", () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; }],
  ];
  const time = new Date(at);
  const tooLate = !windowEndsAt || time > new Date(windowEndsAt);
  const save = async () => {
    setBusy(true);
    try {
      await call("/api/chat/scheduled", "POST", { phone, number, text, sendAt: time.toISOString() });
      toast.success(`It will be sent on ${when(time)}`);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Box title="Send later" sub={`To +${phone}`} onClose={onClose}>
      <textarea autoFocus value={text} maxLength={4000} rows={4} onChange={(e) => setText(e.target.value)} placeholder="Write the message" aria-label="Message" className={field} />
      <div className="my-3 flex flex-wrap gap-1.5">
        {quick.map(([label, get]) => <button key={label} onClick={() => setAt(local(get()))} className="rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-600 hover:border-emerald-300 hover:text-emerald-700">{label}</button>)}
      </div>
      <label className="block text-xs font-semibold text-gray-600">
        Day and time
        <input type="datetime-local" value={at} min={local(new Date())} onChange={(e) => setAt(e.target.value)} className={`${field} mt-1 font-normal`} />
      </label>
      {tooLate && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          WhatsApp lets you write freely only for 24 hours after the customer&apos;s last message{windowEndsAt ? `, so until ${when(windowEndsAt)}` : ""}. This message will only go out if they write to you again before the time you chose.
        </p>
      )}
      <button onClick={save} disabled={busy || !text.trim() || !at} className={main}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Clock3 size={16} />} Send later</button>
    </Box>
  );
}

export function PaymentModal({ phone, number, name, windowEndsAt, onClose, onSent }: Target & { name: string; windowEndsAt: string | null; onClose: () => void; onSent: () => void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await call("/api/chat/payment", "POST", { phone, number, amount, note, name });
      toast.success("Payment link sent");
      onSent();
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Box title="Ask for a payment" sub={`A Razorpay link is sent to +${phone}`} onClose={onClose}>
      <label className="block text-xs font-semibold text-gray-600">
        Amount in ₹
        <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="500" className={`${field} mt-1 text-lg font-bold`} />
      </label>
      <label className="mt-3 block text-xs font-semibold text-gray-600">
        What is it for? <span className="font-normal text-gray-400">(the customer sees this)</span>
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Advance for wedding photos" className={`${field} mt-1 font-normal`} />
      </label>
      {!windowEndsAt && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">The customer has not written in the last 24 hours, so WhatsApp won&apos;t allow a payment link now.</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}{/not connected/i.test(error) && <> <Link href="/ecommerce/orders/settings" className="font-bold underline">Open Order settings</Link></>}</p>}
      <button onClick={send} disabled={busy || !(Number(amount) >= 1) || !windowEndsAt} className={main}>{busy ? <Loader2 size={16} className="animate-spin" /> : <IndianRupee size={16} />} Send payment link</button>
    </Box>
  );
}

const PAY: Record<string, [string, string]> = { PENDING: ["Not paid yet", "text-amber-700"], PAID: ["Paid", "text-emerald-700"], CANCELLED: ["Cancelled", "text-gray-500"], EXPIRED: ["Expired", "text-gray-500"] };

/** Planned messages and payment links of the open chat, above the message box. */
export function WaitingList({ context, onChange }: { context: ChatContext | null; onChange: () => void }) {
  const [busy, setBusy] = useState("");
  const [closed, setClosed] = useState<string[]>([]);
  const planned = context?.scheduled || [];
  const payments = (context?.payments || []).filter((p) => !closed.includes(p._id));
  if (!planned.length && !payments.length) return null;
  const run = async (id: string, job: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await job();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
      onChange();
    }
  };
  const link = "shrink-0 font-bold hover:underline disabled:opacity-50";
  return (
    <div className="mb-2 max-h-32 space-y-1 overflow-y-auto">
      {planned.map((m) => (
        <div key={m._id} className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs ${m.status === "failed" ? "bg-red-50 text-red-700" : "bg-sky-50 text-sky-800"}`}>
          <Clock3 size={13} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate" title={m.error || m.text}><b>{m.status === "failed" ? "Not sent" : m.status === "sending" ? "Sending" : when(m.sendAt)}:</b> {m.status === "failed" ? `${m.error} “${m.text}”` : m.text}</span>
          {m.status !== "sending" && <button disabled={busy === m._id} onClick={() => run(m._id, () => call(`/api/chat/scheduled?id=${m._id}`, "DELETE"))} className={link}>{m.status === "failed" ? "Close" : "Cancel"}</button>}
        </div>
      ))}
      {payments.map((p) => (
        <div key={p._id} className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs text-gray-700 ring-1 ring-gray-200">
          <IndianRupee size={13} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate"><b>₹{p.amount.toLocaleString("en-IN")}</b>{p.note && ` · ${p.note}`} · <b className={PAY[p.status][1]}>{PAY[p.status][0]}</b></span>
          {p.status === "PENDING" ? (
            <>
              <button disabled={busy === p._id} onClick={() => run(p._id, async () => { const r = await call<{ success: boolean; status: string }>("/api/chat/payment", "PATCH", { id: p._id, action: "check" }); toast.info(PAY[r.status]?.[0] || "Checked"); })} className={`${link} text-emerald-700`}>Check</button>
              <button disabled={busy === p._id} onClick={() => window.confirm("Cancel this payment link? The customer can't pay with it any more.") && run(p._id, () => call("/api/chat/payment", "PATCH", { id: p._id, action: "cancel" }))} className={`${link} text-gray-500`}>Cancel</button>
            </>
          ) : (
            <button onClick={() => setClosed([...closed, p._id])} aria-label="Hide" className="shrink-0 text-gray-400 hover:text-gray-700"><X size={13} /></button>
          )}
        </div>
      ))}
    </div>
  );
}
