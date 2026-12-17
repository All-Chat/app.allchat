"use client";

import { useState } from "react";
import {
  Link2, Type, Wifi, Contact, Mail, MessageSquare, Phone, MapPin, IndianRupee, CalendarDays, FileText, Layers, QrCode, MessageCircle,
} from "lucide-react";
import { DEFAULT_DESIGN } from "@/lib/qr/engine";
import { cx } from "./ui";
import QRShell from "./QRShell";
import StaticQR from "./StaticQR";

const NAV = [
  { group: "Links & social", items: [
    { id: "url", label: "Website / Link", icon: Link2 },
    { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
    { id: "location", label: "Location", icon: MapPin },
    { id: "email", label: "Email", icon: Mail },
    { id: "sms", label: "SMS", icon: MessageSquare },
    { id: "phone", label: "Phone call", icon: Phone },
  ] },
  { group: "Business", items: [
    { id: "upi", label: "UPI payment", icon: IndianRupee },
    { id: "vcard", label: "Contact card", icon: Contact },
    { id: "wifi", label: "Wi-Fi", icon: Wifi },
    { id: "event", label: "Event", icon: CalendarDays },
  ] },
  { group: "More", items: [
    { id: "text", label: "Plain text", icon: Type },
    { id: "file", label: "Text file", icon: FileText },
    { id: "bulk", label: "Bulk QR codes", icon: Layers },
  ] },
];
const ALL = NAV.flatMap((g) => g.items);

export default function QRGeneratorApp() {
  const [view, setView] = useState("url");
  const [design, setDesign] = useState({ ...DEFAULT_DESIGN, gradient: { ...DEFAULT_DESIGN.gradient } });
  const [logo, setLogo] = useState(null);

  return (
    <QRShell icon={QrCode} title="QR Code Generator" description="Make QR codes for links, WhatsApp, UPI, Wi-Fi and more, with your own colours, logo and frame." wide>
      {(toast) => (
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* QR type list */}
          <aside className="w-full lg:w-56 shrink-0 lg:sticky lg:top-24">
            <div className="lg:hidden flex gap-2 overflow-x-auto qr-scroll pb-2">
              {ALL.map((it) => (
                <button key={it.id} type="button" onClick={() => setView(it.id)} className={cx("shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold border", view === it.id ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-slate-600 border-slate-200")}>
                  <it.icon size={13} /> {it.label}
                </button>
              ))}
            </div>
            <nav className="hidden lg:block bg-white rounded-2xl border border-slate-200 p-3 space-y-5">
              {NAV.map((g) => (
                <div key={g.group}>
                  <p className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">{g.group}</p>
                  {g.items.map((it) => (
                    <button key={it.id} type="button" onClick={() => setView(it.id)} className={cx("w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition", view === it.id ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100")}>
                      <it.icon size={16} className={view === it.id ? "" : "text-slate-400"} /> {it.label}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
          </aside>
          <div className="flex-1 min-w-0 w-full">
            <StaticQR key={view} type={view} design={design} setDesign={setDesign} logo={logo} setLogo={setLogo} toast={toast} />
          </div>
        </div>
      )}
    </QRShell>
  );
}
