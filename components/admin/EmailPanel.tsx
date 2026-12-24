"use client";

/** Admin Panel → Email: mail server, address and password, and a test. */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import PasswordInput from "@/components/ui/PasswordInput";

const box = "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
const label = "block text-sm font-semibold text-slate-700";
const main = "flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500";

export default function EmailPanel() {
  const [f, setF] = useState({ host: "smtp.gmail.com", port: "465", user: "", password: "", from: "" });
  const [saved, setSaved] = useState<boolean | null>(null);
  const [test, setTest] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    fetch("/api/admin/email", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!on) return;
        if (!d.success) throw new Error(d.message);
        setSaved(d.hasPassword);
        if (d.mail.host) setF((x) => ({ ...x, host: d.mail.host, port: String(d.mail.port), user: d.mail.user, from: d.mail.from || "" }));
      })
      .catch((e) => on && setError(e.message || "Could not load this page. Please reload it."));
    return () => {
      on = false;
    };
  }, []);
  const send = async (what: "save" | "test", body: unknown) => {
    setBusy(what);
    setError("");
    try {
      const d = await (await fetch("/api/admin/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (!d.success) throw new Error(d.message);
      toast.success(what === "save" ? "Email account saved" : "Test email sent. Please look in your inbox.");
      if (what === "save") {
        setSaved(true);
        setF((x) => ({ ...x, password: "" }));
      }
    } catch (e) {
      setError((e as Error).message || "Please try again.");
    }
    setBusy("");
  };
  if (saved === null) return error ? <p role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p> : <Loader2 className="mx-auto mt-16 animate-spin text-emerald-600" />;
  return (
    <div className="max-w-2xl space-y-5">
      <form onSubmit={(e) => { e.preventDefault(); send("save", { mail: { ...f, port: Number(f.port) } }); }} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Email address<input type="email" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} placeholder="hello@yourcompany.com" required className={box} /></label>
          <label className={label}>Password of this email<PasswordInput autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder={saved ? "Saved. Type only to change it" : ""} className={box} /></label>
          <label className={label}>Mail server (SMTP)<input value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} required className={box} /></label>
          <label className={label}>Port<select value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} className={box}><option value="465">465 (usual)</option><option value="587">587</option></select></label>
          <label className={`${label} sm:col-span-2`}>Shown as sender (optional)<input type="email" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} placeholder="Only if it is different from the address above" className={box} /></label>
        </div>
        <p className="text-sm text-slate-500">Gmail: the server is smtp.gmail.com, and you need an <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener" className="font-semibold text-emerald-700 underline">app password</a>, not your normal one. The password is saved encrypted.</p>
        <button disabled={!!busy} className={main}>{busy === "save" && <Loader2 size={15} className="animate-spin" />} Save email account</button>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); send("test", { test }); }} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className={`${label} min-w-0 flex-1 basis-60`}>Send a test email to<input type="email" value={test} onChange={(e) => setTest(e.target.value)} required className={box} /></label>
        <button disabled={!saved || !!busy || !test} className={main}>{busy === "test" && <Loader2 size={15} className="animate-spin" />} Send test</button>
      </form>
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
    </div>
  );
}
