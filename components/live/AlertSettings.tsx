"use client";

/** The bell in Live Chat: sound and pop-up on this computer. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import Switch from "@/components/ui/Switch";
import { play, readChoice, saveChoice, type AlertChoice } from "@/components/live/sound";

export default function AlertSettings() {
  const [open, setOpen] = useState(false), [off, setOff] = useState(false);
  const [c, setC] = useState<AlertChoice>({ sound: true, popup: true });
  const [permission, setPermission] = useState<NotificationPermission | "none">("none");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => { setC(readChoice()); setPermission(typeof Notification === "undefined" ? "none" : Notification.permission); }, 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const save = (next: AlertChoice) => { setC(next); saveChoice(next); };
  const ask = async () => { try { setPermission(await Notification.requestPermission()); } catch { /* old browser */ } };
  const Icon = c.sound || c.popup ? Bell : BellOff;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => { setOff(document.body.dataset.replyAlerts === "off"); setOpen(!open); }} aria-expanded={open} aria-label="Alerts for new messages" title="Alerts for new messages" className="rounded-full p-2 text-gray-600 hover:bg-gray-200"><Icon className="h-5 w-5" /></button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-72 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
          {off && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Reply alerts on the website are off for you in Settings → Alerts.</p>}
          <Switch on={c.sound} onChange={(sound) => { save({ ...c, sound }); if (sound) play("message"); }} label="Sound" hint="When a customer writes." />
          <Switch on={c.popup} onChange={(popup) => { save({ ...c, popup }); if (popup && permission === "default") ask(); }} label="Pop-up" hint="Shows who wrote, on every page." />
          {c.popup && permission === "default" && <button type="button" onClick={ask} className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Also show it when this page is in the background</button>}
          {c.popup && permission === "denied" && <p className="text-xs text-amber-800">Your browser blocks pop-ups from this site. Allow notifications in the browser settings to see them in the background.</p>}
          <p className="text-xs text-slate-600">Only for this computer. This page must stay open in your browser. <Link href="/settings#alerts" className="font-semibold text-emerald-700 underline">All alert settings</Link></p>
        </div>
      )}
    </div>
  );
}
