"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useBrand } from "@/components/BrandProvider";
import InstallApp from "@/components/phone/InstallApp";
import { usePhone } from "@/components/phone/install";

/** Public: anybody can open it on a phone and install the app, no login needed. */
export default function DownloadPage() {
  const brand = useBrand(), phone = usePhone();
  const [qr, setQr] = useState("");
  useEffect(() => { if (phone === "computer") QRCode.toDataURL(`${window.location.origin}/download`, { width: 360, margin: 1 }).then(setQr).catch(() => {}); }, [phone]);
  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- the app icon of this brand */}
        <img src="/api/app-icon?size=192" alt="" width={96} height={96} className="mx-auto h-24 w-24 rounded-3xl border border-slate-200 shadow-sm" />
        <h1 className="mt-4 text-center text-2xl font-extrabold text-slate-900">{brand.name}</h1>
        <p className="mb-6 mt-1 text-center text-sm text-slate-600">Your chats and customers as an app, with alerts for new messages.</p>
        {qr && (
          <div className="mb-6 rounded-2xl bg-slate-50 p-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- made in the browser */}
            <img src={qr} alt="QR code of this page" className="mx-auto h-40 w-40" />
            <p className="mt-2 text-sm font-semibold text-slate-800">Scan it with your phone&apos;s camera</p>
          </div>
        )}
        <InstallApp name={brand.name} />
        <p className="mt-6 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">After installing, open the app, sign in, and switch alerts on under Customer Support → Phone App. <a href="/chat" className="font-semibold text-emerald-700 underline">Open in the browser</a></p>
      </div>
    </main>
  );
}
