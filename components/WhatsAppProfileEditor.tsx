/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @next/next/no-img-element */
"use client";

/** Settings → WhatsApp Numbers: name, photo and business info customers see for one number. */
import { useRef, useState } from "react";
import { Camera, ChevronDown, Loader2, RefreshCw, Save, UserRound } from "lucide-react";
import { toast } from "react-toastify";
import { NAME_READY, WA_VERTICALS } from "@/lib/whatsapp-profile";

const API = "/api/settings/whatsapp-profile";
const PHOTO_SIZE = 640;

const STATUS: Record<string, [string, string]> = {
  PENDING_REVIEW: ["Waiting for WhatsApp review", "bg-amber-50 text-amber-700"],
  APPROVED: ["Approved", "bg-emerald-50 text-emerald-700"],
  AVAILABLE_WITHOUT_REVIEW: ["Ready to use", "bg-emerald-50 text-emerald-700"],
  DECLINED: ["Declined by WhatsApp", "bg-red-50 text-red-700"],
  EXPIRED: ["Approval expired. Send the name again", "bg-red-50 text-red-700"],
};

const toForm = (p: any) => ({
  about: p.about, description: p.description, address: p.address, email: p.email, vertical: p.vertical,
  site1: p.websites[0] || "", site2: p.websites[1] || "",
});

/** WhatsApp shows a square photo: cut the middle square and shrink it. */
async function squarePhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new Error("This file could not be opened as a photo. Use a JPG or PNG.");
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The photo could not be prepared."))), "image/jpeg", 0.9),
  );
}

export default function WhatsAppProfileEditor({ numberId, label, onRenamed }: { numberId: string; label: string; onRenamed: () => void }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [labelText, setLabelText] = useState(label);
  const [newName, setNewName] = useState("");
  const [pin, setPin] = useState("");
  const [askPin, setAskPin] = useState(false);
  const [localPhoto, setLocalPhoto] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async (keepForm = false) => {
    setError("");
    setBusy((b) => b || "load");
    try {
      const d = await fetch(`${API}?numberId=${numberId}`, { cache: "no-store" }).then((r) => r.json());
      if (!d.success) throw new Error(d.message || "Could not load the WhatsApp profile.");
      setData(d);
      if (!keepForm) setForm(toForm(d.profile));
      setAskPin(!d.name.hasPin);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy((b) => (b === "load" ? "" : b));
    }
  };

  const toggle = () => {
    if (!open && !data) void load();
    setOpen(!open);
  };

  const send = async (action: string, payload: Record<string, any> | FormData) => {
    setBusy(action);
    try {
      const init: RequestInit = payload instanceof FormData
        ? { method: "POST", body: payload }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numberId, action, ...payload }) };
      const d = await fetch(API, init).then((r) => r.json());
      if (d.needsPin) setAskPin(true);
      if (!d.success) throw new Error(d.message || "Could not save.");
      toast.success(d.message);
      return true;
    } catch (e: any) {
      toast.error(e.message);
      return false;
    } finally {
      setBusy("");
    }
  };

  const choosePhoto = async (file?: File) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    try {
      const photo = await squarePhoto(file);
      const body = new FormData();
      body.append("numberId", numberId);
      body.append("photo", photo, "profile.jpg");
      if (await send("photo", body)) setLocalPhoto(URL.createObjectURL(photo));
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveLabel = async () => {
    if (await send("label", { label: labelText })) onRenamed();
  };

  const sendName = async () => {
    if (!window.confirm(`Ask WhatsApp to change this number's name to "${newName.trim()}"?`)) return;
    if (await send("name", { name: newName })) {
      setNewName("");
      await load(true);
    }
  };

  const applyName = async () => {
    if (!window.confirm("Switch this number to its new WhatsApp name now?")) return;
    if (await send("applyName", { pin })) {
      setPin("");
      await load(true);
    }
  };

  const saved = data ? toForm(data.profile) : null;
  const changes: Record<string, any> = {};
  if (saved && form) {
    for (const k of ["about", "description", "address", "email", "vertical"] as const) {
      if (form[k] !== saved[k]) changes[k] = form[k];
    }
    if (form.site1 !== saved.site1 || form.site2 !== saved.site2) changes.websites = [form.site1, form.site2];
  }
  const saveProfile = async () => {
    if (await send("profile", changes)) await load();
  };

  const input = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
  const title = "text-[11px] font-bold uppercase tracking-wider text-slate-500";
  const dark = "flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50";
  const name = data?.name;
  const photo = localPhoto || data?.profile.pictureUrl;
  const review = name?.requestedStatus && name.requestedStatus !== "NONE" ? name.requestedStatus : "";
  // Once the requested name is live there is nothing left to switch to.
  const showReview = review && !(NAME_READY.includes(review) && name.requested && name.requested === name.current);
  const canApply = showReview && NAME_READY.includes(review);
  const knownVertical = !form?.vertical || WA_VERTICALS.some(([v]) => v === form.vertical);

  const field = (key: string, text: string, max: number, placeholder = "") => (
    <label className="block">
      <span className={title}>{text}</span>
      <input value={form[key]} maxLength={max} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={input} />
    </label>
  );

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700">
        <span className="flex items-center gap-2"><UserRound size={16} /> Name & profile photo</span>
        <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-4 space-y-5">
          <div>
            <label className="block">
              <span className={title}>Name inside AllChat</span>
              <div className="flex items-end gap-2">
                <input value={labelText} maxLength={60} onChange={(e) => setLabelText(e.target.value)} className={input} />
                <button type="button" onClick={saveLabel} disabled={!!busy || !labelText.trim() || labelText.trim() === label} className={dark}>
                  {busy === "label" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save
                </button>
              </div>
            </label>
            <p className="mt-1 text-xs text-slate-500">Only you and your team see this name.</p>
          </div>

          {!data && !error && <div className="flex justify-center py-4"><Loader2 className="animate-spin text-slate-400" size={20} /></div>}

          {error && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <span>{error}</span>
              <button type="button" onClick={() => load(!!form)} disabled={!!busy} className="flex shrink-0 items-center gap-1 font-bold"><RefreshCw size={13} /> Try again</button>
            </div>
          )}

          {data && form && (
            <>
              <div className="flex items-center gap-4">
                <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-400">
                  {photo ? <img src={photo} alt="WhatsApp profile" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : <UserRound size={34} />}
                  {busy === "photo" && <span className="absolute inset-0 flex items-center justify-center bg-white/70"><Loader2 className="animate-spin text-slate-600" size={20} /></span>}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">{name.current || "No WhatsApp name yet"}</p>
                  <p className="text-xs text-slate-500">{name.phone}</p>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" aria-label="Profile photo" onChange={(e) => choosePhoto(e.target.files?.[0])} />
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className="mt-2 flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <Camera size={14} /> {photo ? "Change photo" : "Add photo"}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-bold text-slate-900">WhatsApp name</p>
                <p className="mt-0.5 text-xs text-slate-500">Customers see this name. WhatsApp reviews every new name before it can be used.</p>

                {showReview && (
                  <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-slate-800">{name.requested || "New name"}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS[review]?.[1] || "bg-slate-100 text-slate-600"}`}>{STATUS[review]?.[0] || review}</span>
                      <button type="button" onClick={() => load(true)} disabled={!!busy} title="Check again" aria-label="Check again" className="text-slate-400 hover:text-slate-700"><RefreshCw size={14} className={busy === "load" ? "animate-spin" : ""} /></button>
                    </div>
                    {canApply && (
                      <div className="flex flex-wrap items-end gap-2">
                        {askPin && (
                          <label className="block">
                            <span className={title}>6-digit WhatsApp PIN</span>
                            <input value={pin} inputMode="numeric" autoComplete="off" maxLength={6} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className={input} />
                          </label>
                        )}
                        <button type="button" onClick={applyName} disabled={!!busy || (askPin && pin.length !== 6)} className={dark}>
                          {busy === "applyName" && <Loader2 size={15} className="animate-spin" />} Use this name now
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-2 flex items-end gap-2">
                  <input value={newName} maxLength={100} onChange={(e) => setNewName(e.target.value)} placeholder="New name for customers" aria-label="New WhatsApp name" className={input} />
                  <button type="button" onClick={sendName} disabled={!!busy || newName.trim().length < 3 || newName.trim() === name.current} className={dark}>
                    {busy === "name" && <Loader2 size={15} className="animate-spin" />} Send for review
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">{field("about", "About", 139, "A short line under your name")}</div>
                <label className="block sm:col-span-2">
                  <span className={title}>Business description</span>
                  <textarea value={form.description} maxLength={512} rows={3} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} />
                </label>
                <label className="block">
                  <span className={title}>Business category</span>
                  <select value={form.vertical} onChange={(e) => setForm({ ...form, vertical: e.target.value })} className={input}>
                    {!saved?.vertical && <option value="">Not set</option>}
                    {!knownVertical && <option value={form.vertical}>{form.vertical === "UNDEFINED" ? "Not set" : form.vertical}</option>}
                    {WA_VERTICALS.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
                  </select>
                </label>
                {field("email", "Email", 128, "you@business.com")}
                <div className="sm:col-span-2">{field("address", "Address", 256)}</div>
                {field("site1", "Website", 256, "https://")}
                {field("site2", "Second website", 256, "https://")}
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={saveProfile} disabled={!!busy || !Object.keys(changes).length} className={dark}>
                  {busy === "profile" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save profile
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
