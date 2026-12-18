/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Pencil, Trash2, Pause, Play, Copy, Users, ScanLine, Gift, UserPlus, UserCheck, UserX, Search, Loader2, Stamp, MessageCircle, Download, RotateCcw, Sparkles, MonitorSmartphone, ShieldAlert, Ban } from "lucide-react";
import { BRAND_ICONS } from "@/lib/qr/brandIcons";
import { Card, Button, Input, BrandIcon, cx, downloadText } from "./ui";
import { ReportsView, ActivityView, CustomerDrawer, ago, STATUS, waLink } from "./SmartQRReports";

const STATUS_ICON = { new: UserPlus, regular: UserCheck, notback: UserX };

export default function SmartQRDetail({ slug, toast }) {
  const [qr, setQr] = useState(null);
  const [dash, setDash] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("overview");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [giveMenu, setGiveMenu] = useState(null); // customer id whose "Give" choices are open
  const [person, setPerson] = useState(null);
  const [url, setUrl] = useState("");

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([
        fetch(`/api/smart-qr/${slug}`).then((r) => r.json()),
        fetch(`/api/smart-qr/${slug}/customers`).then((r) => r.json()),
      ]);
      if (!a.owner) throw new Error("This Smart QR was not found, or it belongs to another account.");
      setQr(a.data);
      setDash(b);
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, [slug]);

  useEffect(() => { setUrl(`${window.location.origin}/s/${slug}`); load(); }, [load, slug]);

  const act = async (id, action, taskId, more = {}) => {
    setGiveMenu(null);
    setBusyId(id + action + (taskId || ""));
    const r = await fetch(`/api/smart-qr/${slug}/customers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, taskId, ...more }) }).then((x) => x.json()).catch(() => ({}));
    setBusyId(null);
    if (!r.success) return toast(r.error || "Failed", "error");
    const finishedMsg = qr?.stamp?.restart === false || more.newCard === false;
    toast({
      redeem: finishedMsg ? "Given! Their card is now finished. No new card for them." : "Given! A new stamp card has started.",
      stamp: "Stamp added",
      approveTask: "Bonus approved. Stamp added.",
      rejectTask: "Bonus rejected",
      stopNewCard: "Done. They won't get a new card after their reward.",
      allowNewCard: "Done. They can collect stamps on a new card.",
    }[action] || "Customer removed");
    load();
  };
  const togglePause = async () => {
    const r = await fetch(`/api/smart-qr/${slug}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !qr.active }) }).then((x) => x.json());
    if (r.success) { setQr(r.data); toast(r.data.active ? "Page is live again" : "Page paused"); }
  };
  const remove = async () => {
    if (!confirm(`Delete "${qr?.name}" forever? The printed QR will stop working and all customer data and reports are deleted. This cannot be undone.`)) return;
    const r = await fetch(`/api/smart-qr/${slug}`, { method: "DELETE" }).then((x) => x.json());
    if (!r.success) return toast(r.error || "Delete failed", "error");
    window.location.href = "/smart-qr";
  };
  const exportCSV = () => {
    const qs = qr.stamp.form?.custom || [];
    const rows = [["Name", "Phone", ...qs.map((q) => q.label), "Status", "Visits", "Stamps", "Rewards redeemed", "Gift won (not given yet)", "First visit", "Last visit"]];
    dash.customers.forEach((c) => rows.push([c.name, c.phone, ...qs.map((q) => c.extra?.[q.id] || ""), STATUS[c.status].label, c.visits, c.stamps, c.rewardsRedeemed, c.prize?.name || "", c.firstVisit?.slice(0, 10), c.lastVisit?.slice(0, 10)]));
    downloadText(rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), `smart-qr-${slug}-customers.csv`, "text/csv");
  };

  if (err) return <Card><p className="text-red-600 font-semibold">{err}</p><Link href="/smart-qr" className="text-emerald-700 font-bold text-sm">Back to Smart QR List</Link></Card>;
  if (!qr || !dash?.success) return <div className="flex items-center justify-center py-24 text-slate-500"><Loader2 className="animate-spin mr-2" /> Loading…</div>;

  const s = dash.summary;
  const total = qr.stamp.total;
  const maxDay = Math.max(1, ...s.days.map((d) => d.scans));
  const list = dash.customers
    .filter((c) => (filter === "all" ? true : filter === "reward" ? qr.stamp.enabled && c.stamps >= total : filter === "bonus" ? c.pendingTasks?.length : c.status === filter))
    .filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q.toLowerCase()));
  const clickRows = (qr.links || []).map((l) => ({ ...l, n: s.clicks?.[l.id] || 0 })).sort((a, b) => b.n - a.n);
  const maxClick = Math.max(1, ...clickRows.map((l) => l.n));

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border border-slate-200" style={{ background: qr.logo ? "#fff" : qr.theme.color }}>
              {qr.logo ? <img src={qr.logo} alt="" className="w-full h-full object-contain" /> : <span className="text-white font-bold text-lg">{qr.name.slice(0, 2).toUpperCase()}</span>}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900 truncate">{qr.name}</h2>
                <span className={cx("text-[10px] font-bold px-2 py-0.5 rounded-full", qr.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{qr.active ? "LIVE" : "PAUSED"}</span>
              </div>
              <div className="flex items-center gap-1.5 text-sm text-slate-500">
                <span className="font-mono truncate">{url.replace(/^https?:\/\//, "")}</span>
                <button type="button" onClick={() => navigator.clipboard.writeText(url).then(() => toast("Link copied"))} className="p-1 hover:text-slate-900"><Copy size={13} /></button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/smart-qr/${slug}/edit`}><Button className="py-2"><Pencil size={15} /> Edit page & QR</Button></Link>
            <a href={url} target="_blank" rel="noopener noreferrer"><Button variant="ghost" className="py-2"><ExternalLink size={15} /> Open</Button></a>
            {qr.stamp.enabled && qr.stamp.counter?.enabled && <Link href={`/smart-qr/${slug}/counter`} target="_blank"><Button variant="dark" className="py-2"><MonitorSmartphone size={15} /> Counter screen</Button></Link>}
            <Button variant="ghost" onClick={load} className="py-2" title="Refresh"><RotateCcw size={15} /></Button>
            <Button variant="ghost" onClick={togglePause} className="py-2">{qr.active ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Resume</>}</Button>
          </div>
        </div>
      </Card>

      {qr.stamp.enabled && !qr.stamp.geo?.enabled && !qr.stamp.counter?.enabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert size={18} className="shrink-0 mt-0.5" />
          <p>Stamps are not checked, so people could collect them from home. <Link href={`/smart-qr/${slug}/edit`} className="font-bold underline">Turn on a location check or counter code</Link> in the stamp card settings.</p>
        </div>
      )}

      <div className="flex gap-1 p-1 bg-white border border-slate-200 rounded-2xl w-fit">
        {[["overview", "Overview & customers"], ["reports", "Reports"], ["activity", "Activity"]].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cx("px-4 py-2 rounded-xl text-sm font-bold transition", tab === k ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-900")}>{l}</button>
        ))}
      </div>

      {person && <CustomerDrawer slug={slug} id={person} total={total} questions={qr.stamp.form?.custom || []} onClose={() => setPerson(null)} />}
      {tab === "reports" && <ReportsView slug={slug} onOpenCustomer={setPerson} />}
      {tab === "activity" && <ActivityView slug={slug} onOpenCustomer={setPerson} />}

      {tab === "overview" && (
        <>
          {s.pendingTasks > 0 && (
            <button type="button" onClick={() => setFilter("bonus")} className="w-full flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-900 hover:bg-amber-100">
              <Gift size={18} className="shrink-0" />
              <span><b>{s.pendingTasks} bonus stamp{s.pendingTasks === 1 ? " is" : "s are"} waiting for you.</b> Check they really followed or reviewed, then approve. Click to see them.</span>
            </button>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Scans today", value: s.today, icon: ScanLine, tint: "text-emerald-700 bg-emerald-50" },
              { label: "Total scans", value: s.scans, icon: ScanLine, tint: "text-indigo-700 bg-indigo-50" },
              { label: "Customers", value: s.people, icon: Users, tint: "text-slate-700 bg-slate-100" },
              { label: qr.stamp.enabled ? "Rewards ready" : "Stamps given", value: qr.stamp.enabled ? s.rewardsReady : s.stampsGiven, icon: Gift, tint: "text-amber-700 bg-amber-50" },
            ].map((t) => (
              <div key={t.label} className="bg-white rounded-2xl border border-slate-200 p-4">
                <span className={cx("w-9 h-9 rounded-xl flex items-center justify-center mb-3", t.tint)}><t.icon size={18} /></span>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{t.value}</div>
                <div className="text-xs font-semibold text-slate-500">{t.label}</div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5">
            <Card title="Scans, last 14 days" icon={ScanLine}>
              <div className="flex items-end gap-1.5 h-40">
                {s.days.map((d) => (
                  <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group">
                    <span className="text-[10px] font-bold text-slate-500 opacity-0 group-hover:opacity-100">{d.scans}</span>
                    <div className="w-full rounded-t-md bg-emerald-600/85 group-hover:bg-emerald-700" style={{ height: `${Math.max(3, (d.scans / maxDay) * 120)}px` }} title={`${d.date}: ${d.scans}`} />
                    <span className="text-[9px] text-slate-400">{d.date.slice(8)}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card title="What people tap" icon={Sparkles}>
              <div className="space-y-2.5">
                {clickRows.map((l) => (
                  <div key={l.id} className="flex items-center gap-3">
                    <BrandIcon type={l.type} size={16} />
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-xs font-semibold text-slate-700"><span className="truncate">{l.label}</span><span className="tabular-nums">{l.n}</span></div>
                      <div className="h-1.5 rounded-full bg-slate-100 mt-1"><div className="h-full rounded-full" style={{ width: `${(l.n / maxClick) * 100}%`, background: BRAND_ICONS[l.type]?.color || "#059669" }} /></div>
                    </div>
                  </div>
                ))}
                {!clickRows.length && <p className="text-sm text-slate-400">No links yet.</p>}
              </div>
            </Card>
          </div>

          <Card title="Customers" icon={Users} right={<Button variant="ghost" onClick={exportCSV} className="py-1.5 text-xs" disabled={!dash.customers.length}><Download size={13} /> Excel (CSV)</Button>}>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {["new", "regular", "notback"].map((k) => {
                const I = STATUS_ICON[k];
                return (
                  <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} className={cx("rounded-2xl p-3 text-left border-2 transition", filter === k ? "border-slate-900" : "border-transparent", STATUS[k].cls)}>
                    <I size={16} />
                    <div className="text-xl font-extrabold mt-1 tabular-nums">{s[k]}</div>
                    <div className="text-[11px] font-bold">{STATUS[k].label}</div>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col sm:flex-row gap-2 mb-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or phone" className="pl-9 py-2" />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
                {[["all", "All"], ["reward", "Reward ready"], ...(s.pendingTasks ? [["bonus", `Bonus waiting (${s.pendingTasks})`]] : [])].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setFilter(k)} className={cx("px-3 py-1.5 rounded-lg", filter === k ? "bg-white shadow-sm text-slate-900" : "text-slate-500")}>{l}</button>
                ))}
              </div>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
              {list.map((c) => {
                const full = qr.stamp.enabled && c.stamps >= total;
                const finished = (qr.stamp.restart === false || c.noNewCard) && c.rewardsRedeemed > 0 && !full;
                const canRestart = qr.stamp.restart !== false;
                const wa = c.phone && waLink(c.phone, `Hi ${c.name || ""}! We miss you at ${qr.name}. Come by this week, your stamp card is waiting 🙂`);
                return (
                  <div key={c.id} className={cx("flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 bg-white", c.status === "notback" && "bg-amber-50/40")}>
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <span className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-600 shrink-0">{(c.name || "?").slice(0, 1).toUpperCase()}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button type="button" onClick={() => setPerson(c.id)} className="font-bold text-slate-900 truncate hover:text-emerald-700 hover:underline">{c.name || "Guest"}</button>
                          <span className={cx("text-[10px] font-bold px-2 py-0.5 rounded-full", STATUS[c.status].cls)}>{STATUS[c.status].label}</span>
                          {full && !c.prize && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400 text-slate-900">🎁 {qr.stamp.gifts?.length ? "Can spin the wheel" : "Reward ready"}</span>}
                          {finished && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">✅ Card finished{c.noNewCard && canRestart ? " (no new card)" : ""}</span>}
                          {!finished && c.noNewCard && canRestart && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700">🚫 No new card after this one</span>}
                          {c.prize && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-800">🎡 Won: {c.prize.name}</span>}
                        </div>
                        <div className="text-xs text-slate-500">{c.visits} visit{c.visits === 1 ? "" : "s"} · {ago(c.lastVisit)}{c.phone ? ` · ${c.phone}` : ""}</div>
                      </div>
                    </div>
                    {c.pendingTasks?.length > 0 && (
                      <div className="flex flex-col gap-1.5 sm:max-w-xs">
                        {c.pendingTasks.map((tid) => {
                          const task = (qr.stamp.tasks || []).find((t) => t.id === tid);
                          return (
                            <div key={tid} className="flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-2 py-1.5">
                              <span className="text-[11px] font-semibold text-amber-900 flex-1 truncate">⏳ {task?.label || "Bonus task"}</span>
                              <button type="button" onClick={() => act(c.id, "approveTask", tid)} className="text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-600 text-white">{busyId === c.id + "approveTask" + tid ? "…" : "Approve"}</button>
                              <button type="button" onClick={() => act(c.id, "rejectTask", tid)} className="text-[11px] font-bold px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600">Reject</button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {qr.stamp.enabled && (
                      <div className="flex items-center gap-1" title={`${c.stamps}/${total} stamps`}>
                        {Array.from({ length: total }).map((_, i) => <span key={i} className={cx("w-2.5 h-2.5 rounded-full", i < c.stamps ? "bg-emerald-600" : "bg-slate-200")} />)}
                      </div>
                    )}
                    <div className="flex gap-1.5 shrink-0">
                      {qr.stamp.enabled && !full && !finished && <IconBtn title="Add a stamp" onClick={() => act(c.id, "stamp")} busy={busyId === c.id + "stamp"}><Stamp size={15} /></IconBtn>}
                      {full && (
                        <div className="relative">
                          <Button onClick={() => (canRestart && !c.noNewCard ? setGiveMenu(giveMenu === c.id ? null : c.id) : act(c.id, "redeem"))} className="py-1.5 px-3 text-xs">
                            {busyId === c.id + "redeem" ? <Loader2 size={13} className="animate-spin" /> : <Gift size={13} />} {c.prize ? `Give ${c.prize.name.length > 14 ? "gift" : `“${c.prize.name}”`}` : "Give reward"}
                          </Button>
                          {giveMenu === c.id && (
                            <div className="absolute right-0 top-full mt-1.5 z-30 w-64 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5">
                              <button type="button" onClick={() => act(c.id, "redeem", undefined, { newCard: true })} className="w-full text-left rounded-xl px-3 py-2 hover:bg-emerald-50">
                                <div className="text-sm font-bold text-slate-900">🔄 Give &amp; start a new card</div>
                                <div className="text-[11px] text-slate-500">They can collect stamps again</div>
                              </button>
                              <button type="button" onClick={() => act(c.id, "redeem", undefined, { newCard: false })} className="w-full text-left rounded-xl px-3 py-2 hover:bg-red-50">
                                <div className="text-sm font-bold text-slate-900">✅ Give &amp; finish (no new card)</div>
                                <div className="text-[11px] text-slate-500">Only for this customer. No more stamps for them</div>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                      {canRestart && !full && (c.noNewCard
                        ? <IconBtn title="Allow a new stamp card for this customer" onClick={() => act(c.id, "allowNewCard")} busy={busyId === c.id + "allowNewCard"}><RotateCcw size={15} className="text-emerald-600" /></IconBtn>
                        : <IconBtn title="No new stamp card for this customer after their reward" onClick={() => confirm(`Stop new stamp cards for ${c.name || "this customer"}? ${c.rewardsRedeemed > 0 ? "They won't be able to collect more stamps." : "Their current card still counts; no new card after the reward."}`) && act(c.id, "stopNewCard")} busy={busyId === c.id + "stopNewCard"}><Ban size={15} className="text-slate-500" /></IconBtn>)}
                      {wa && <a href={wa} target="_blank" rel="noopener noreferrer" title="Message on WhatsApp"><IconBtn><MessageCircle size={15} className="text-green-600" /></IconBtn></a>}
                      <IconBtn title="Remove customer" onClick={() => confirm(`Remove ${c.name || "this customer"} and their history?`) && act(c.id, "delete")}><Trash2 size={15} className="text-red-500" /></IconBtn>
                    </div>
                  </div>
                );
              })}
              {!list.length && <p className="text-center text-sm text-slate-400 py-10 bg-white">{dash.customers.length ? "No customers match." : "No customers yet. Put your QR on the counter and they will show up here."}</p>}
            </div>
          </Card>
        </>
      )}

      <div className="flex justify-end">
        <Button variant="danger" onClick={remove} className="py-2"><Trash2 size={15} /> Delete this Smart QR</Button>
      </div>
    </div>
  );
}

const IconBtn = ({ children, busy, ...p }) => (
  <button type="button" {...p} className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center">
    {busy ? <Loader2 size={15} className="animate-spin" /> : children}
  </button>
);
