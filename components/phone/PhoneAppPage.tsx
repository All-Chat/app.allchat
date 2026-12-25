"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Smartphone, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { useBrand } from "@/components/BrandProvider";
import InstallApp from "@/components/phone/InstallApp";
import { call } from "@/components/chat/ChatTools";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, mainBtn, plainBtn } from "@/components/ui/Shell";

type Device = { _id: string; name: string; endpoint: string; createdAt: string };
type Data = { success: boolean; publicKey: string; devices: Device[] };
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

export default function PhoneAppPage() {
  const brand = useBrand();
  const [data, setData] = useState<Data | null>(null);
  const [mine, setMine] = useState("");
  const [support, setSupport] = useState<"yes" | "no" | "iphone">("yes");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => call<Data>("/api/push").then(setData).catch((e) => toast.error(e.message)), []);
  useEffect(() => {
    load();
    const app = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true, apple = /iPhone|iPad/.test(navigator.userAgent);
    const t = setTimeout(async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") return setSupport(apple && !app ? "iphone" : "no");
      const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
      setMine((await reg?.pushManager.getSubscription().catch(() => null))?.endpoint || "");
    }, 0);
    return () => clearTimeout(t);
  }, [load]);
  const on = !!mine && !!data?.devices.some((d) => d.endpoint === mine);

  const switchOn = async () => {
    setBusy("on");
    try {
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Your browser does not allow alerts from this site. Allow notifications in its settings, then try again.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      // An old one can belong to another server key
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(data!.publicKey) });
      await call("/api/push", "POST", { subscription: sub.toJSON() });
      setMine(sub.endpoint);
      await load();
      toast.success("Alerts are on for this device");
    } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const remove = async (d: Device) => {
    setBusy(d._id);
    try {
      if (d.endpoint === mine) { await (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription())?.unsubscribe(); setMine(""); }
      await call(`/api/push?id=${d._id}`, "DELETE");
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const test = async () => { setBusy("test"); try { await call("/api/push", "POST", { test: true }); toast.success("Sent. It should appear in a moment."); } catch (e) { toast.error((e as Error).message); } setBusy(""); };
  return (
    <Shell loading={!data}>
      {data && (
        <>
          <PageHeader icon={Smartphone} title="Phone App" description={`${brand.name} as an app on your phone or computer, with alerts also when it is closed.`} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className={`${card} space-y-3 text-sm text-slate-700`}>
              <h2 className="text-base font-bold text-slate-900">1. Put it on your phone</h2>
              <InstallApp name={brand.name} />
              <p className="border-t border-slate-100 pt-3">For your team: open <a href="/download" className="font-semibold text-emerald-700 underline">the install page</a> and share its address. No login is needed to install.</p>
            </section>
            <section className={`${card} space-y-4`}>
              <h2 className="font-bold">2. Switch alerts on</h2>
              {support === "iphone" ? <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">On an iPhone, alerts work only in the app. Do step 1 first, open the app from your home screen, and come back to this page.</p>
                : support === "no" ? <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">This browser can&apos;t show alerts. Please use Chrome, Edge, Firefox or Safari.</p>
                : on ? <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">Alerts are on for this device.</p>
                : <button onClick={switchOn} disabled={!!busy} className={mainBtn}>{busy === "on" && <Loader2 size={14} className="animate-spin" />} Switch alerts on for this device</button>}
              <p className="text-xs text-slate-600">You are told when a customer writes or calls, about chats for later, late tickets, and when someone mentions you. A chat that belongs to someone else tells only that person.</p>
              {!!data.devices.length && (
                <>
                  <h3 className="border-t border-slate-100 pt-4 text-sm font-bold">Your devices</h3>
                  <ul className="divide-y divide-slate-100">{data.devices.map((d) => <li key={d._id} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{d.name}{d.endpoint === mine && " (this one)"}</b><span className="text-xs text-slate-600">since {new Date(d.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></span><button disabled={!!busy} onClick={() => remove(d)} aria-label={`Remove ${d.name}`} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-red-700"><Trash2 size={16} /></button></li>)}</ul>
                  <button onClick={test} disabled={!!busy} className={plainBtn}>{busy === "test" && <Loader2 size={14} className="animate-spin" />} Send a test alert</button>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </Shell>
  );
}
