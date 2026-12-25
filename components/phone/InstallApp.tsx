"use client";

import { useState } from "react";
import { CheckCircle2, Download } from "lucide-react";
import { installNow, useInApp, useInstall, usePhone } from "@/components/phone/install";
import { mainBtn } from "@/components/ui/Shell";

const STEPS = {
  android: { name: "Android", list: ["Open this page in Chrome", "Tap the three dots at the top right", "Tap “Add to home screen”, then “Install”"] },
  iphone: { name: "iPhone", list: ["Open this page in Safari", "Tap the share button (a square with an arrow)", "Tap “Add to Home Screen”, then “Add”"] },
  computer: { name: "Computer", list: ["Open this page in Chrome or Edge", "Click the install sign next to the web address", "Click “Install”"] },
};

/** The install button where the browser allows one, and the steps for this kind of phone. */
export default function InstallApp({ name }: { name: string }) {
  const install = useInstall(), phone = usePhone(), inApp = useInApp();
  const [done, setDone] = useState(false);
  if (inApp) return <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900"><CheckCircle2 size={18} /> You are using the app right now.</p>;
  if (done) return <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900"><CheckCircle2 size={18} /> {name} is being installed. Look for it between your other apps.</p>;
  const mine = phone || "android", rest = (Object.keys(STEPS) as (keyof typeof STEPS)[]).filter((k) => k !== mine);
  const steps = (k: keyof typeof STEPS) => <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-slate-700">{STEPS[k].list.map((s) => <li key={s}>{s}</li>)}</ol>;
  return (
    <div className="space-y-4">
      {install && <button type="button" onClick={async () => setDone(await installNow())} className={`${mainBtn} w-full !py-3 !text-base`}><Download size={18} /> Install {name}</button>}
      <div><p className="text-sm font-bold text-slate-900">{install ? "Or by hand" : `How to install on ${mine === "computer" ? "a computer" : STEPS[mine].name}`}</p>{steps(mine)}</div>
      <details className="text-sm text-slate-700"><summary className="cursor-pointer font-semibold text-emerald-700">Another phone or a computer</summary>{rest.map((k) => <div key={k} className="mt-3"><p className="font-bold text-slate-900">{STEPS[k].name}</p>{steps(k)}</div>)}</details>
    </div>
  );
}
