/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ScanLine, Users, Gift, UserX, BarChart3, Pencil, ExternalLink, Copy, Sparkles, Loader2, Search, MonitorSmartphone } from "lucide-react";
import { Button, Input, cx } from "./ui";

export default function SmartQRList({ toast }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/smart-qr")
      .then((r) => r.json())
      .then((r) => (r.success ? setItems(r.items) : setErr(r.error || "Could not load")))
      .catch(() => setErr("Network error"));
  }, []);

  if (err) return <p className="text-red-600">{err}</p>;
  if (!items) return <div className="flex items-center justify-center py-24 text-slate-500"><Loader2 className="animate-spin mr-2" /> Loading…</div>;

  if (!items.length) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 text-center py-16 px-6">
        <div className="w-16 h-16 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto mb-5"><Sparkles size={28} /></div>
        <h2 className="text-xl font-bold text-slate-900">No Smart QR yet</h2>
        <p className="text-slate-500 mt-2 mb-6 max-w-lg mx-auto">Make one QR for the counter. Customers follow you, leave reviews and collect stamps. You see who&apos;s new, who&apos;s regular and who hasn&apos;t come back.</p>
        <Link href="/smart-qr/create"><Button className="px-6 py-3"><Plus size={16} /> Create Smart QR</Button></Link>
      </div>
    );
  }

  const shown = items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()));
  const copy = async (url) => { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { toast("Copy failed", "error"); } };

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Smart QRs" className="pl-9 py-2" />
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {shown.map((it) => {
          const url = `${origin}/s/${it.slug}`;
          const s = it.summary;
          return (
            <div key={it.slug} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border border-slate-200" style={{ background: it.logo ? "#fff" : it.theme?.color || "#0f5e46" }}>
                  {it.logo ? <img src={it.logo} alt="" className="w-full h-full object-contain" /> : <span className="text-white font-bold">{it.name.slice(0, 2).toUpperCase()}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 truncate">{it.name}</h3>
                    <span className={cx("text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0", it.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{it.active ? "LIVE" : "PAUSED"}</span>
                  </div>
                  <button type="button" onClick={() => copy(url)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 font-mono truncate max-w-full"><span className="truncate">/s/{it.slug}</span><Copy size={11} /></button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 my-4 text-center">
                {[
                  [ScanLine, s.today, "Today"],
                  [Users, s.people, "People"],
                  [UserX, s.notback, "Not back"],
                  [Gift, s.rewardsReady, "Rewards"],
                ].map(([I, v, l]) => (
                  <div key={l} className="bg-slate-50 rounded-xl py-2">
                    <I size={13} className="mx-auto text-slate-400" />
                    <div className="font-extrabold text-slate-900 tabular-nums">{v}</div>
                    <div className="text-[10px] font-semibold text-slate-500">{l}</div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500 mb-4">{s.scans} total scans · {s.regular} regulars</p>
              {it.stamp?.enabled && (
                it.stamp.counter?.enabled ? (
                  <Link href={`/smart-qr/${it.slug}/counter`} target="_blank" className="block mb-2">
                    <Button variant="dark" className="w-full py-2"><MonitorSmartphone size={15} /> Counter screen · {it.stamp.counter.mode === "onetime" ? `Get code (${it.stamp.counter.digits} digits)` : "changing code"}</Button>
                  </Link>
                ) : (
                  <Link href={`/smart-qr/${it.slug}/edit`} className="block mb-3 text-[11px] text-amber-700 font-semibold hover:underline">⚠ Stamps aren&apos;t checked. Turn on a staff code or location check →</Link>
                )
              )}
              <div className="mt-auto flex gap-2">
                <Link href={`/smart-qr/${it.slug}`} className="flex-1"><Button className="w-full py-2"><BarChart3 size={15} /> Reports</Button></Link>
                <Link href={`/smart-qr/${it.slug}/edit`}><Button variant="ghost" className="py-2"><Pencil size={15} /></Button></Link>
                <a href={url} target="_blank" rel="noopener noreferrer"><Button variant="ghost" className="py-2"><ExternalLink size={15} /></Button></a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
