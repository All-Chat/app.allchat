"use client";

import Link from "next/link";
import { Plus, Sparkles, ScanLine, BarChart3 } from "lucide-react";
import QRShell from "./QRShell";
import SmartQRBuilder from "./SmartQRBuilder";
import SmartQRList from "./SmartQRList";
import SmartQRDetail from "./SmartQRDetail";

const NewBtn = () => (
  <Link href="/smart-qr/create" className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow-sm">
    <Plus size={16} /> Create Smart QR
  </Link>
);

export function SmartQRListPage() {
  return (
    <QRShell icon={ScanLine} title="Smart QR List" description="All your Smart QRs. Open Reports to see who scanned, who tapped what and who hasn't come back." actions={<NewBtn />}>
      {(toast) => <SmartQRList toast={toast} />}
    </QRShell>
  );
}

export function SmartQRCreatePage() {
  return (
    <QRShell icon={Sparkles} title="Create Smart QR" description="One QR for your counter: followers, reviews, directions and a stamp card that brings customers back." back={{ href: "/smart-qr", label: "Smart QR List" }} wide>
      {(toast) => <SmartQRBuilder toast={toast} />}
    </QRShell>
  );
}

export function SmartQREditPage({ slug }) {
  return (
    <QRShell icon={Sparkles} title="Edit Smart QR" description="Change anything. The printed QR code stays the same." back={{ href: `/smart-qr/${slug}`, label: "Back to reports" }} wide>
      {(toast) => <SmartQRBuilder slug={slug} toast={toast} />}
    </QRShell>
  );
}

export function SmartQRDetailPage({ slug }) {
  return (
    <QRShell icon={BarChart3} title="Smart QR Reports" description="Scans, customers, link taps and stamp cards." back={{ href: "/smart-qr", label: "Smart QR List" }}>
      {(toast) => <SmartQRDetail slug={slug} toast={toast} />}
    </QRShell>
  );
}
