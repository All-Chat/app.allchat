/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/** Settings → Business details: the account's own business information (KYC). */
import { useEffect, useState } from "react";
import { Building2, BadgeCheck, Loader2, Save, Clock } from "lucide-react";
import { toast } from "react-toastify";

const EMPTY = { businessName: "", gstin: "", contactName: "", contactPhone: "", contactEmail: "", address: "", verified: false, verifiedAt: null as string | null };

export default function BusinessDetailsCard() {
  const [k, setK] = useState<any>(EMPTY);
  const [saved, setSaved] = useState<any>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/account/business", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setK({ ...EMPTY, ...d.kyc });
          setSaved({ ...EMPTY, ...d.kyc });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const fields: [string, string, string][] = [
    ["businessName", "Business / legal name *", "Acme Traders Pvt Ltd"],
    ["gstin", "GSTIN or business ID", "22AAAAA0000A1Z5"],
    ["contactName", "Contact person", "Full name"],
    ["contactPhone", "Contact phone", "+91 98765 43210"],
    ["contactEmail", "Contact email", "you@business.com"],
  ];
  const dirty = JSON.stringify(k) !== JSON.stringify(saved);
  const changingVerified = saved.verified && dirty;

  const save = async () => {
    setSaving(true);
    try {
      const d = await fetch("/api/account/business", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(k) }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Couldn't save");
      setK({ ...EMPTY, ...d.kyc });
      setSaved({ ...EMPTY, ...d.kyc });
      toast.success(d.unverified ? "Saved. Your details will be verified again." : "Business details saved");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";

  return (
    <div className="ac-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600"><Building2 size={20} /></span>
          <div>
            <p className="font-bold text-slate-900">Business details</p>
            <p className="mt-0.5 max-w-xl text-xs text-slate-500">The business that owns this account. Needed to keep your WhatsApp messaging compliant and your account verified.</p>
          </div>
        </div>
        {!loading && (
          saved.verified ? (
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700"><BadgeCheck size={13} /> Verified</span>
          ) : (
            <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700"><Clock size={13} /> {saved.businessName ? "Waiting for verification" : "Not filled in"}</span>
          )
        )}
      </div>

      {loading ? (
        <div className="mt-4 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={18} /></div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map(([key, label, ph]) => (
              <label key={key} className="block">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
                <input value={k[key] || ""} onChange={(e) => setK({ ...k, [key]: e.target.value })} placeholder={ph} className={`${input} mt-1`} />
              </label>
            ))}
            <label className="block sm:col-span-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Registered address</span>
              <textarea value={k.address || ""} onChange={(e) => setK({ ...k, address: e.target.value })} rows={2} className={`${input} mt-1`} />
            </label>
          </div>
          {changingVerified && <p className="mt-3 text-xs font-semibold text-amber-700">Changing verified details sends your account back for verification.</p>}
          <div className="mt-4 flex justify-end">
            <button onClick={save} disabled={saving || !dirty || !k.businessName?.trim()} className="flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save business details
            </button>
          </div>
        </>
      )}
    </div>
  );
}
