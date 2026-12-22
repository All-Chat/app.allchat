/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";
import MessageContactButton from "@/components/MessageContactButton";
import { X, Loader2, ScanLine, Users, UserPlus, Repeat, MousePointerClick, Percent, Stamp, Gift, Download, Smartphone, Clock, CalendarDays, Info, Phone, MessageCircle, PartyPopper } from "lucide-react";
import { BRAND_ICONS } from "@/lib/qr/brandIcons";
import { Card, BrandIcon, cx, downloadText } from "./ui";

export const ago = (d) => {
  if (!d) return "—";
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  const days = Math.floor(s / 86400);
  return days === 1 ? "yesterday" : `${days} days ago`;
};
const when = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const STATUS = {
  new: { label: "New", cls: "bg-blue-50 text-blue-700" },
  regular: { label: "Regular", cls: "bg-emerald-50 text-emerald-700" },
  notback: { label: "Not back", cls: "bg-amber-50 text-amber-700" },
};

export const waLink = (phone, text) =>
  `https://wa.me/${String(phone || "").replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

function eventText(e) {
  if (e.type === "scan") return e.first ? "scanned for the first time" : "scanned the QR";
  if (e.type === "click") return `tapped “${e.link?.label || "a link"}”`;
  if (e.type === "stamp") {
    if (e.check === "task") return `got a bonus stamp for “${e.link?.label || "a task"}”${e.by === "owner" ? " (approved by you)" : ""}`;
    if (e.by === "owner" || e.check === "owner") return "got a stamp (added by you)";
    const how = { location: "location", code: "counter code", otp: "one-time code" };
    const parts = (e.check || "").split("+").filter((x) => how[x]).map((x) => how[x]);
    const where = Number.isFinite(e.distance) ? `, ${e.distance >= 1000 ? (e.distance / 1000).toFixed(1) + " km" : e.distance + " m"} from shop` : "";
    if (parts.length) return `collected a stamp ✓ checked by ${parts.join(" + ")}${where}`;
    return e.check === "none" ? "collected a stamp ⚠ not checked (could be from anywhere)" : "collected a stamp";
  }
  if (e.type === "spin") return `spun the wheel and won “${e.prize || "a gift"}” 🎉`;
  if (e.type === "reward") return e.prize ? `was given “${e.prize}”` : "got the reward";
  return e.type;
}

function EventIcon({ e }) {
  if (e.type === "click") return <span className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center shrink-0"><BrandIcon type={e.link?.type} size={15} /></span>;
  const m = { scan: [ScanLine, "bg-emerald-50 text-emerald-700"], stamp: [Stamp, "bg-indigo-50 text-indigo-700"], reward: [Gift, "bg-amber-50 text-amber-700"], spin: [PartyPopper, "bg-fuchsia-50 text-fuchsia-700"] }[e.type] || [ScanLine, "bg-slate-100"];
  const I = m[0];
  return <span className={cx("w-8 h-8 rounded-full flex items-center justify-center shrink-0", m[1])}><I size={15} /></span>;
}

function useReport(slug, query) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setData(null);
    fetch(`/api/smart-qr/${slug}/reports?${query}`)
      .then((r) => r.json())
      .then((r) => (r.success ? setData(r) : setErr(r.error || "Could not load")))
      .catch(() => setErr("Network error"));
  }, [slug, query]);
  useEffect(() => { load(); }, [load]);
  return [data, err, load];
}

const Loading = () => <div className="flex items-center justify-center py-20 text-slate-500"><Loader2 className="animate-spin mr-2" size={18} /> Loading…</div>;

function Bars({ values, labels, color = "#059669", height = 120, fmt }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex items-end gap-1" style={{ height: height + 28 }}>
      {values.map((v, i) => (
        <div key={i} className="flex-1 flex flex-col items-center justify-end gap-1 group min-w-0">
          <span className="text-[10px] font-bold text-slate-500 opacity-0 group-hover:opacity-100">{v}</span>
          <div className="w-full rounded-t" style={{ height: Math.max(2, (v / max) * height), background: v ? color : "#e2e8f0" }} title={fmt ? fmt(i, v) : `${labels[i]}: ${v}`} />
          <span className="text-[9px] text-slate-400 truncate w-full text-center">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

const PERIODS = [[7, "7 days"], [30, "30 days"], [90, "3 months"], [365, "1 year"]];

/* ---------------- Reports tab ---------------- */

export function ReportsView({ slug, onOpenCustomer }) {
  const [days, setDays] = useState(30);
  const [data, err] = useReport(slug, `days=${days}`);
  const [open, setOpen] = useState({});
  if (err) return <Card><p className="text-red-600">{err}</p></Card>;

  const t = data?.totals;
  const daily = data?.daily || [];
  const step = days > 30 ? Math.ceil(daily.length / 30) : 1;
  const grouped = [];
  for (let i = 0; i < daily.length; i += step) {
    const chunk = daily.slice(i, i + step);
    grouped.push({ date: chunk[0].date, scans: chunk.reduce((a, d) => a + d.scans, 0), people: chunk.reduce((a, d) => a + d.people, 0) });
  }
  const maxG = Math.max(1, ...grouped.map((g) => g.scans));

  const exportCSV = () => {
    const rows = [["When", "Who", "What", "Link", "Device"]];
    data.activity.forEach((e) => rows.push([new Date(e.at).toISOString(), e.name, e.type, e.link?.label || "", e.device || ""]));
    rows.push([], ["Link", "Taps", "People"]);
    data.links.forEach((l) => rows.push([l.label, l.taps, l.people.map((p) => `${p.name} (${p.count})`).join("; ")]));
    downloadText(rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), `smart-qr-${slug}-report-${days}d.csv`, "text/csv");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          {PERIODS.map(([d, l]) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={cx("px-3.5 py-1.5 rounded-lg text-xs font-bold", days === d ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-900")}>{l}</button>
          ))}
        </div>
        <button type="button" onClick={exportCSV} disabled={!data} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40"><Download size={14} /> Download report (CSV)</button>
      </div>

      {!data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              ["Scans", t.scans, ScanLine, "text-emerald-700 bg-emerald-50"],
              ["People", t.people, Users, "text-slate-700 bg-slate-100"],
              ["New people", t.newPeople, UserPlus, "text-blue-700 bg-blue-50"],
              ["Came back", t.returning, Repeat, "text-teal-700 bg-teal-50"],
              ["Link taps", t.taps, MousePointerClick, "text-pink-700 bg-pink-50"],
              ["Tap rate", `${t.tapRate}%`, Percent, "text-violet-700 bg-violet-50"],
              [t.unchecked ? `Stamps (${t.unchecked} not checked)` : "Stamps given", t.stamps, Stamp, "text-indigo-700 bg-indigo-50"],
              ["Rewards given", t.rewards, Gift, "text-amber-700 bg-amber-50"],
            ].map(([label, v, I, tint]) => (
              <div key={label} className="bg-white rounded-2xl border border-slate-200 p-4">
                <span className={cx("w-8 h-8 rounded-lg flex items-center justify-center mb-2", tint)}><I size={16} /></span>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{v}</div>
                <div className="text-xs font-semibold text-slate-500">{label}</div>
              </div>
            ))}
          </div>

          <Card title="Scans and people per day" icon={ScanLine} right={<span className="flex items-center gap-3 text-[11px] font-semibold text-slate-500"><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> Scans</span><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> People</span></span>}>
            <div className="flex items-end gap-1 h-44">
              {grouped.map((g) => (
                <div key={g.date} className="flex-1 flex flex-col items-center justify-end h-full min-w-0" title={`${g.date}: ${g.scans} scans, ${g.people} people`}>
                  <div className="w-full flex items-end gap-px justify-center flex-1">
                    <div className="w-1/2 rounded-t bg-emerald-600" style={{ height: `${Math.max(1, (g.scans / maxG) * 100)}%` }} />
                    <div className="w-1/2 rounded-t bg-amber-400" style={{ height: `${Math.max(1, (g.people / maxG) * 100)}%` }} />
                  </div>
                  <span className="text-[9px] text-slate-400 mt-1">{g.date.slice(8)}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Who tapped what" icon={MousePointerClick}>
            <p className="flex items-start gap-1.5 text-xs text-slate-500 -mt-1 mb-4">
              <Info size={13} className="shrink-0 mt-0.5" /> You see who tapped each button, for example “Follow on Instagram”. Instagram and Google don&apos;t tell any website if the person really followed or posted the review, so a tap is the closest we can know.
            </p>
            <div className="grid md:grid-cols-2 gap-3">
              {data.links.map((l) => {
                const show = open[l.id] ? l.people : l.people.slice(0, 5);
                return (
                  <div key={l.id} className="rounded-2xl border border-slate-200 p-4">
                    <div className="flex items-center gap-3 mb-3">
                      <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: (BRAND_ICONS[l.type]?.color || "#059669") + "18" }}><BrandIcon type={l.type} size={18} /></span>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-slate-900 text-sm truncate">{l.label}</div>
                        <div className="text-xs text-slate-500">{l.taps} tap{l.taps === 1 ? "" : "s"} · {l.people.length} {l.people.length === 1 ? "person" : "people"}</div>
                      </div>
                      <span className="text-lg font-extrabold tabular-nums text-slate-900">{l.taps}</span>
                    </div>
                    {l.people.length ? (
                      <ul className="space-y-1">
                        {show.map((p) => (
                          <li key={p.id || "anon"} className="flex items-center justify-between text-sm">
                            <button type="button" disabled={!p.id} onClick={() => p.id && onOpenCustomer(p.id)} className="font-semibold text-slate-700 hover:text-emerald-700 truncate text-left">{p.name}</button>
                            <span className="text-xs text-slate-400 shrink-0 ml-2">{p.count}× · {ago(p.last)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-xs text-slate-400">Nobody tapped this yet.</p>}
                    {l.people.length > 5 && (
                      <button type="button" onClick={() => setOpen((o) => ({ ...o, [l.id]: !o[l.id] }))} className="text-xs font-bold text-emerald-700 mt-2">{open[l.id] ? "Show less" : `Show all ${l.people.length}`}</button>
                    )}
                  </div>
                );
              })}
              {!data.links.length && <p className="text-sm text-slate-400">No links on your page.</p>}
            </div>
          </Card>

          <div className="grid lg:grid-cols-2 gap-5">
            <Card title="Busy hours (when people scan)" icon={Clock}>
              <Bars values={data.hours} labels={data.hours.map((_, i) => (i % 3 === 0 ? `${i % 12 || 12}${i < 12 ? "a" : "p"}` : ""))} fmt={(i, v) => `${i % 12 || 12}${i < 12 ? " AM" : " PM"}: ${v} scans`} />
            </Card>
            <Card title="Busy days" icon={CalendarDays}>
              <Bars values={data.weekdays} labels={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]} color="#6366f1" />
            </Card>
          </div>

          {data.giftsWon?.length > 0 && (
            <Card title="Gifts won on the wheel" icon={PartyPopper}>
              {(() => {
                const sum = data.giftsWon.reduce((a, g) => a + g.n, 0) || 1;
                return (
                  <div className="space-y-2">
                    {data.giftsWon.map((g) => (
                      <div key={g.name} className="flex items-center gap-3 text-sm">
                        <span className="w-40 font-semibold text-slate-700 truncate">{g.name}</span>
                        <div className="flex-1 h-2.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-fuchsia-500" style={{ width: `${(g.n / sum) * 100}%` }} /></div>
                        <span className="w-16 text-right text-xs text-slate-500 tabular-nums">{g.n} · {Math.round((g.n / sum) * 100)}%</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </Card>
          )}

          <Card title="Phones people use" icon={Smartphone}>
            {(() => {
              const entries = Object.entries(data.devices).sort((a, b) => b[1] - a[1]);
              const sum = entries.reduce((a, [, n]) => a + n, 0) || 1;
              return entries.length ? (
                <div className="space-y-2">
                  {entries.map(([d, n]) => (
                    <div key={d} className="flex items-center gap-3 text-sm">
                      <span className="w-20 font-semibold text-slate-700">{d}</span>
                      <div className="flex-1 h-2.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(n / sum) * 100}%` }} /></div>
                      <span className="w-16 text-right text-xs text-slate-500 tabular-nums">{Math.round((n / sum) * 100)}% · {n}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-400">No scans in this period.</p>;
            })()}
          </Card>
        </>
      )}
    </div>
  );
}

/* ---------------- Activity tab ---------------- */

export function ActivityView({ slug, onOpenCustomer }) {
  const [days, setDays] = useState(7);
  const [type, setType] = useState("all");
  const [data, err, reload] = useReport(slug, `days=${days}`);
  if (err) return <Card><p className="text-red-600">{err}</p></Card>;
  const list = (data?.activity || []).filter((e) => type === "all" || e.type === type);
  return (
    <Card title="Live activity" icon={Clock} right={<button type="button" onClick={reload} className="text-xs font-bold text-emerald-700">Refresh</button>}>
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
          {[["all", "Everything"], ["scan", "Scans"], ["click", "Taps"], ["stamp", "Stamps"], ["spin", "Spins"], ["reward", "Rewards"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setType(k)} className={cx("px-3 py-1.5 rounded-lg", type === k ? "bg-white shadow-sm text-slate-900" : "text-slate-500")}>{l}</button>
          ))}
        </div>
        <div className="flex gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
          {PERIODS.slice(0, 3).map(([d, l]) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={cx("px-3 py-1.5 rounded-lg", days === d ? "bg-white shadow-sm text-slate-900" : "text-slate-500")}>{l}</button>
          ))}
        </div>
      </div>
      {!data ? <Loading /> : (
        <ul className="divide-y divide-slate-100">
          {list.map((e, i) => (
            <li key={i} className="flex items-center gap-3 py-2.5">
              <EventIcon e={e} />
              <div className="flex-1 min-w-0 text-sm">
                <button type="button" disabled={!e.customer} onClick={() => e.customer && onOpenCustomer(e.customer)} className="font-bold text-slate-900 hover:text-emerald-700">{e.name}</button>{" "}
                <span className="text-slate-600">{eventText(e)}</span>
                {e.first && <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">NEW</span>}
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs text-slate-500">{ago(e.at)}</div>
                {e.device && <div className="text-[10px] text-slate-400">{e.device}</div>}
              </div>
            </li>
          ))}
          {!list.length && <p className="text-center text-sm text-slate-400 py-10">Nothing here yet.</p>}
        </ul>
      )}
    </Card>
  );
}

/* ---------------- One customer ---------------- */

export function CustomerDrawer({ slug, id, total, onClose, questions = [] }) {
  const [data, err] = useReport(slug, `customer=${id}`);
  const c = data?.customer;
  return (
    <div className="fixed inset-0 z-[120]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <aside className="absolute right-0 top-0 bottom-0 w-full max-w-md bg-slate-50 shadow-2xl overflow-y-auto qr-slide">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
          <span className="font-bold text-slate-900">Customer details</span>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Close"><X size={18} /></button>
        </div>
        {err ? <p className="p-5 text-red-600">{err}</p> : !data ? <Loading /> : (
          <div className="p-5 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center text-lg font-bold">{c.name.slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><span className="font-bold text-lg text-slate-900 truncate">{c.name}</span><span className={cx("text-[10px] font-bold px-2 py-0.5 rounded-full", STATUS[c.status].cls)}>{STATUS[c.status].label}</span></div>
                  <div className="text-xs text-slate-500">First came {ago(c.firstVisit)} · last seen {ago(c.lastVisit)}</div>
                </div>
              </div>
              {c.phone && (
                <div className="flex flex-wrap gap-2 mt-4">
                  <MessageContactButton phone={c.phone} />
                  <a href={`tel:${c.phone}`} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-700"><Phone size={14} /> {c.phone}</a>
                  <a href={waLink(c.phone)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-green-50 text-sm font-semibold text-green-700"><MessageCircle size={14} /> WhatsApp</a>
                </div>
              )}
              <div className="grid grid-cols-4 gap-2 mt-4 text-center">
                {[["Visits", c.visits], ["Stamps", `${c.stamps}/${total}`], ["All stamps", c.totalStamps], ["Rewards", c.rewardsRedeemed]].map(([l, v]) => (
                  <div key={l} className="bg-slate-50 rounded-xl py-2"><div className="font-extrabold text-slate-900">{v}</div><div className="text-[10px] font-semibold text-slate-500">{l}</div></div>
                ))}
              </div>
            </div>
            {questions.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h4 className="text-sm font-bold text-slate-900 mb-3">Their answers</h4>
                <dl className="space-y-2">
                  {questions.map((q) => (
                    <div key={q.id} className="flex justify-between gap-3 text-sm">
                      <dt className="text-slate-500">{q.label}</dt>
                      <dd className="font-semibold text-slate-800 text-right break-words">{c.extra?.[q.id] || <span className="text-slate-300 font-normal">—</span>}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h4 className="text-sm font-bold text-slate-900 mb-3">Buttons they tapped</h4>
              {data.taps.length ? data.taps.map((t) => (
                <div key={t.id} className="flex items-center gap-2.5 py-1.5 text-sm">
                  <BrandIcon type={t.type} size={16} /><span className="flex-1 font-semibold text-slate-700">{t.label}</span><span className="text-xs text-slate-500">{t.n}×</span>
                </div>
              )) : <p className="text-xs text-slate-400">They haven&apos;t tapped any button yet.</p>}
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h4 className="text-sm font-bold text-slate-900 mb-3">Timeline</h4>
              <ol className="relative border-l-2 border-slate-100 ml-4 space-y-3">
                {data.events.map((e, i) => (
                  <li key={i} className="ml-5 relative">
                    <span className="absolute -left-[37px] top-0"><EventIcon e={e} /></span>
                    <div className="text-sm text-slate-700 pt-1">{eventText(e).replace(/^./, (x) => x.toUpperCase())}</div>
                    <div className="text-[11px] text-slate-400">{when(e.at)}{e.device ? ` · ${e.device}` : ""}</div>
                  </li>
                ))}
                {!data.events.length && <p className="ml-5 text-xs text-slate-400">No history yet.</p>}
              </ol>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
