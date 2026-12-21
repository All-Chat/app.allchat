"use client";

import { useMemo, useState } from "react";
import { Upload, Download, Layers, Loader2 } from "lucide-react";
import { qrDataURL } from "@/lib/qr/engine";
import { Card, Field, Input, TextArea, Select, Button, Segmented } from "./ui";
import DesignPanel from "./DesignPanel";
import QRPreview from "./QRPreview";

const esc = (s) => String(s || "").replace(/([\\;,:"])/g, "\\$1");
const digits = (s) => String(s || "").replace(/[^\d+]/g, "");
const icsDate = (v) => (v ? v.replace(/[-:]/g, "").slice(0, 13) + "00" : "");

function withScheme(u) {
  const v = (u || "").trim();
  if (!v) return "";
  return /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : "https://" + v;
}

export function buildPayload(type, f) {
  switch (type) {
    case "url": return withScheme(f.url);
    case "text": return f.text || "";
    case "wifi": return f.ssid ? `WIFI:T:${f.enc || "WPA"};S:${esc(f.ssid)};P:${f.enc === "nopass" ? "" : esc(f.pass)};${f.hidden ? "H:true;" : ""};` : "";
    case "vcard": {
      if (!f.first && !f.last && !f.phone && !f.email) return "";
      const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${f.last || ""};${f.first || ""};;;`, `FN:${[f.first, f.last].filter(Boolean).join(" ")}`];
      if (f.org) lines.push(`ORG:${f.org}`);
      if (f.title) lines.push(`TITLE:${f.title}`);
      if (f.phone) lines.push(`TEL;TYPE=CELL:${f.phone}`);
      if (f.work) lines.push(`TEL;TYPE=WORK:${f.work}`);
      if (f.email) lines.push(`EMAIL:${f.email}`);
      if (f.site) lines.push(`URL:${withScheme(f.site)}`);
      if (f.address) lines.push(`ADR:;;${f.address};;;;`);
      lines.push("END:VCARD");
      return lines.join("\n");
    }
    case "email": {
      if (!f.to) return "";
      const q = new URLSearchParams();
      if (f.subject) q.set("subject", f.subject);
      if (f.body) q.set("body", f.body);
      const qs = q.toString().replace(/\+/g, "%20");
      return `mailto:${f.to}${qs ? "?" + qs : ""}`;
    }
    case "sms": return f.phone ? `SMSTO:${digits(f.phone)}:${f.msg || ""}` : "";
    case "phone": return f.phone ? `tel:${digits(f.phone)}` : "";
    case "whatsapp": {
      const n = digits(f.phone).replace(/^\+/, "");
      if (!n) return "";
      return `https://wa.me/${n}${f.msg ? "?text=" + encodeURIComponent(f.msg) : ""}`;
    }
    case "location":
      if (f.mode === "coords") return f.lat && f.lng ? `https://www.google.com/maps/search/?api=1&query=${f.lat},${f.lng}` : "";
      return f.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.address)}` : "";
    case "upi": {
      if (!f.pa) return "";
      const p = [`pa=${encodeURIComponent(f.pa.trim())}`];
      if (f.pn) p.push(`pn=${encodeURIComponent(f.pn)}`);
      if (f.am) p.push(`am=${encodeURIComponent(Number(f.am).toFixed(2))}`);
      p.push("cu=INR");
      if (f.tn) p.push(`tn=${encodeURIComponent(f.tn)}`);
      return `upi://pay?${p.join("&")}`;
    }
    case "event": {
      if (!f.title || !f.start) return "";
      const l = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", `SUMMARY:${f.title}`, `DTSTART:${icsDate(f.start)}`];
      if (f.end) l.push(`DTEND:${icsDate(f.end)}`);
      if (f.location) l.push(`LOCATION:${f.location}`);
      if (f.notes) l.push(`DESCRIPTION:${f.notes}`);
      l.push("END:VEVENT", "END:VCALENDAR");
      return l.join("\n");
    }
    case "file": return f.fileData || "";
    default: return "";
  }
}

const TITLES = {
  url: ["Website / Link", "Open any website, Google Form, YouTube video or social profile."],
  text: ["Plain text", "Show a message when someone scans."],
  wifi: ["Wi-Fi", "Guests join your Wi-Fi without typing the password."],
  vcard: ["Contact card", "Save your name, phone and email straight to their contacts."],
  email: ["Email", "Open a ready-to-send email."],
  sms: ["SMS", "Open a ready-to-send text message."],
  phone: ["Phone call", "Call a number with one tap."],
  whatsapp: ["WhatsApp chat", "Start a WhatsApp chat with you, with a pre-filled message."],
  location: ["Location", "Open your shop on Google Maps."],
  upi: ["UPI payment", "Get paid with any UPI app: GPay, PhonePe, Paytm."],
  event: ["Event", "Add an event to their calendar."],
  file: ["Text file", "Put a small text file (up to 3 KB) inside the code."],
  bulk: ["Bulk QR codes", "Make up to 100 QR codes at once, one per line, and download them as a ZIP."],
};

export default function StaticQR({ type, design, setDesign, logo, setLogo, toast }) {
  const [f, setF] = useState({ enc: "WPA", mode: "address" });
  const [bulkText, setBulkText] = useState("");
  const [bulk, setBulk] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));

  const data = useMemo(() => (type === "bulk" ? null : buildPayload(type, f)), [type, f]);
  const [title, sub] = TITLES[type] || TITLES.url;

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2900) return toast("File too large (max ~3 KB)", "error");
    const r = new FileReader();
    r.onload = () => setF((s) => ({ ...s, fileData: r.result || "", fileName: file.name }));
    r.readAsText(file);
  };

  const makeBulk = async () => {
    const lines = bulkText.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return toast("Enter at least one line", "error");
    if (lines.length > 100) return toast("Max 100 codes at once", "error");
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    const out = lines.map((line) => ({ line, src: qrDataURL(line, { ...design, logoImg: logo?.img, cell: 14 }) }));
    setBulk(out);
    setBusy(false);
    toast(`Made ${out.filter((o) => o.src).length} QR codes`);
  };

  const zipBulk = async () => {
    setBusy(true);
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    bulk.forEach((b, i) => {
      if (!b.src) return;
      const safe = b.line.replace(/^https?:\/\//, "").replace(/[^\w.-]+/g, "_").slice(0, 40);
      zip.file(`${String(i + 1).padStart(3, "0")}-${safe}.png`, b.src.split(",")[1], { base64: true });
    });
    const blob = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "qr-codes.zip";
    a.click();
    setBusy(false);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
      <div className="min-w-0 xl:col-start-1 xl:row-start-1">
        <Card>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500 mb-5">{sub}</p>

          {type === "url" && <Field label="Link"><Input value={f.url || ""} onChange={set("url")} placeholder="https://example.com" autoFocus /></Field>}
          {type === "text" && <Field label="Message"><TextArea rows={4} value={f.text || ""} onChange={set("text")} placeholder="Type your message..." /></Field>}

          {type === "wifi" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Network name (SSID)" className="sm:col-span-2"><Input value={f.ssid || ""} onChange={set("ssid")} placeholder="MyCafe_WiFi" /></Field>
              <Field label="Password"><Input value={f.pass || ""} onChange={set("pass")} placeholder="Password" disabled={f.enc === "nopass"} /></Field>
              <Field label="Security">
                <Select value={f.enc} onChange={set("enc")}><option value="WPA">WPA / WPA2 / WPA3</option><option value="WEP">WEP</option><option value="nopass">No password</option></Select>
              </Field>
              <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={!!f.hidden} onChange={set("hidden")} className="accent-emerald-700" /> Hidden network</label>
            </div>
          )}

          {type === "vcard" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="First name"><Input value={f.first || ""} onChange={set("first")} /></Field>
              <Field label="Last name"><Input value={f.last || ""} onChange={set("last")} /></Field>
              <Field label="Mobile"><Input value={f.phone || ""} onChange={set("phone")} placeholder="+91 98765 43210" /></Field>
              <Field label="Work phone"><Input value={f.work || ""} onChange={set("work")} /></Field>
              <Field label="Email"><Input type="email" value={f.email || ""} onChange={set("email")} /></Field>
              <Field label="Website"><Input value={f.site || ""} onChange={set("site")} /></Field>
              <Field label="Company"><Input value={f.org || ""} onChange={set("org")} /></Field>
              <Field label="Job title"><Input value={f.title || ""} onChange={set("title")} /></Field>
              <Field label="Address" className="sm:col-span-2"><Input value={f.address || ""} onChange={set("address")} /></Field>
            </div>
          )}

          {type === "email" && (
            <div className="space-y-3">
              <Field label="Send to"><Input type="email" value={f.to || ""} onChange={set("to")} placeholder="hello@example.com" /></Field>
              <Field label="Subject"><Input value={f.subject || ""} onChange={set("subject")} /></Field>
              <Field label="Message"><TextArea rows={3} value={f.body || ""} onChange={set("body")} /></Field>
            </div>
          )}

          {(type === "sms" || type === "whatsapp" || type === "phone") && (
            <div className="space-y-3">
              <Field label="Phone number" hint={type === "whatsapp" ? "With country code, e.g. 919876543210" : undefined}><Input value={f.phone || ""} onChange={set("phone")} placeholder="+91 98765 43210" /></Field>
              {type !== "phone" && <Field label="Message (optional)"><TextArea rows={3} value={f.msg || ""} onChange={set("msg")} placeholder="Hi! I saw your QR code..." /></Field>}
            </div>
          )}

          {type === "location" && (
            <div className="space-y-3">
              <Segmented value={f.mode} onChange={set("mode")} options={[{ value: "address", label: "Address / place name" }, { value: "coords", label: "Coordinates" }]} />
              {f.mode === "coords" ? (
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
                  <Field label="Latitude"><Input value={f.lat || ""} onChange={set("lat")} placeholder="28.6139" /></Field>
                  <Field label="Longitude"><Input value={f.lng || ""} onChange={set("lng")} placeholder="77.2090" /></Field>
                </div>
              ) : (
                <Field label="Address or place"><Input value={f.address || ""} onChange={set("address")} placeholder="Brew & Bite, Connaught Place, Delhi" /></Field>
              )}
            </div>
          )}

          {type === "upi" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="UPI ID" className="sm:col-span-2"><Input value={f.pa || ""} onChange={set("pa")} placeholder="yourname@okaxis" /></Field>
              <Field label="Payee name"><Input value={f.pn || ""} onChange={set("pn")} placeholder="Brew & Bite" /></Field>
              <Field label="Amount (optional)" hint="Leave empty so the customer types it"><Input type="number" min="0" value={f.am || ""} onChange={set("am")} placeholder="₹" /></Field>
              <Field label="Note (optional)" className="sm:col-span-2"><Input value={f.tn || ""} onChange={set("tn")} placeholder="Order #123" /></Field>
            </div>
          )}

          {type === "event" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Event name" className="sm:col-span-2"><Input value={f.title || ""} onChange={set("title")} /></Field>
              <Field label="Starts"><Input type="datetime-local" value={f.start || ""} onChange={set("start")} /></Field>
              <Field label="Ends"><Input type="datetime-local" value={f.end || ""} onChange={set("end")} /></Field>
              <Field label="Location" className="sm:col-span-2"><Input value={f.location || ""} onChange={set("location")} /></Field>
              <Field label="Notes" className="sm:col-span-2"><TextArea rows={2} value={f.notes || ""} onChange={set("notes")} /></Field>
            </div>
          )}

          {type === "file" && (
            <label className="w-full h-28 border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-100 rounded-xl">
              <Upload size={24} className="mb-2 text-slate-400" />
              <span className="text-sm font-semibold text-slate-500">{f.fileName || "Upload a text file (~3 KB)"}</span>
              <input type="file" accept=".txt,.csv,.vcf,.json,.xml,.url" onChange={onFile} className="hidden" />
            </label>
          )}

          {type === "bulk" && (
            <div className="space-y-3">
              <TextArea rows={7} value={bulkText} onChange={(e) => { setBulkText(e.target.value); setBulk([]); }} placeholder={"https://google.com\nhttps://youtube.com\nTable 1\nTable 2"} className="font-mono text-xs" />
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
                <Button onClick={makeBulk} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Layers size={16} />} Make QR codes</Button>
                {bulk.length > 0 && <Button variant="ghost" onClick={zipBulk} disabled={busy}><Download size={16} /> Download all (ZIP)</Button>}
              </div>
              {bulk.length > 0 && (
                <div className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3 max-h-[420px] overflow-y-auto qr-scroll pr-1">
                  {bulk.map((b, i) => (
                    <a key={i} href={b.src || undefined} download={`qr-${i + 1}.png`} className="block bg-slate-50 rounded-xl p-2 border border-slate-200 hover:border-emerald-500">
                      {b.src ? <img src={b.src} alt={b.line} className="w-full" /> : <div className="aspect-square flex items-center justify-center text-[10px] text-red-600">Too long</div>}
                      <p className="text-[10px] text-slate-500 truncate mt-1">{b.line}</p>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="min-w-0 order-last xl:order-none xl:col-start-1 xl:row-start-2">
        <DesignPanel design={design} setDesign={setDesign} logo={logo} setLogo={setLogo} />
      </div>

      <div className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2 xl:self-start xl:sticky xl:top-24">
        {type === "bulk" ? (
          <QRPreview data={(bulkText.split("\n").find((l) => l.trim()) || "").trim() || null} design={design} logo={logo} toast={toast} emptyText="Your design preview shows here" name="qrcode" />
        ) : (
          <QRPreview data={data || null} design={design} logo={logo} toast={toast} name={`qrcode-${type}`} />
        )}
      </div>
    </div>
  );
}
