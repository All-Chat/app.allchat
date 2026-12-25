"use client";

/** Admin Panel → Setup → Menu order: every dropdown and link with its place, and buttons to move it. */
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { bottomLinks, categories, topLinks, type IconType } from "@/components/navConfig";
import { type MenuOrder, moveTo, orderedMenu } from "@/lib/menu-order";

const USUAL = { top: topLinks, categories, bottom: bottomLinks };
type Menu = ReturnType<typeof orderedMenu<(typeof topLinks)[number], (typeof categories)[number]>>;
const asOrder = (m: Menu): MenuOrder => ({ top: m.top.map((l) => l.href), bottom: m.bottom.map((l) => l.href), categories: m.categories.map((c) => c.title), links: Object.fromEntries(m.categories.map((c) => [c.title, c.items.map((l) => l.href)])) });
const same = (a: Menu, b: Menu) => JSON.stringify(asOrder(a)) === JSON.stringify(asOrder(b));

function Row({ name, icon: Icon, at, of, move, children }: { name: string; icon: IconType; at: number; of: number; move: (to: number) => void; children?: React.ReactNode }) {
  const arrow = "grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30";
  return (
    <div className="flex items-center gap-2 py-1.5 sm:gap-3">
      <Icon className="h-[18px] w-[18px] shrink-0 text-slate-500" />
      <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{name}</span>
      {children}
      <select aria-label={`Place of ${name}`} value={at} onChange={(e) => move(Number(e.target.value))} className="h-9 rounded-lg border border-slate-200 bg-white px-1.5 text-sm text-slate-900">{Array.from({ length: of }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}</select>
      <button type="button" aria-label={`Move ${name} up`} disabled={!at} onClick={() => move(at - 1)} className={arrow}><ArrowUp size={16} /></button>
      <button type="button" aria-label={`Move ${name} down`} disabled={at === of - 1} onClick={() => move(at + 1)} className={arrow}><ArrowDown size={16} /></button>
    </div>
  );
}

export default function MenuOrderPanel() {
  const [saved, setSaved] = useState<Menu | null>(null), [menu, setMenu] = useState<Menu | null>(null);
  const [open, setOpen] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const show = (o: MenuOrder | null) => { const m = orderedMenu(USUAL, o); setSaved(m); setMenu(m); };
  const load = useCallback(async () => {
    try {
      const d = await (await fetch("/api/admin/menu", { cache: "no-store" })).json();
      if (!d.success) throw new Error(d.message);
      show(d.order);
    } catch (e) { setError((e as Error).message || "Could not load the menu. Please reload this page."); }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  if (!menu || !saved) return error ? <p role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p> : <Loader2 aria-label="Loading" className="mx-auto mt-16 animate-spin text-emerald-600" />;

  const changed = !same(menu, saved), usual = orderedMenu(USUAL, null);
  const save = async () => {
    setBusy(true);
    try {
      // The usual order is saved as "nothing chosen", so later changes of AllChat itself come through
      const d = await (await fetch("/api/admin/menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: same(menu, usual) ? null : asOrder(menu) }) })).json();
      if (!d.success) throw new Error(d.message || "Could not save. Please try again.");
      show(d.order);
      window.dispatchEvent(new CustomEvent("ac:menu-order", { detail: d.order }));
      toast.success("Saved. Others see it when they open the next page.");
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const box = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
  const plain = (title: string, key: "top" | "bottom") => (
    <section className={box}><h2 className="mb-2 font-bold text-slate-900">{title}</h2>{menu[key].map((l, i) => <Row key={l.href} name={l.name} icon={l.icon} at={i} of={menu[key].length} move={(to) => setMenu({ ...menu, [key]: moveTo(menu[key], i, to) })} />)}</section>
  );
  return (
    <div className="max-w-3xl space-y-5">
      <div className="sticky top-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <p className="min-w-0 flex-1 basis-40 px-2 text-sm text-slate-600">{changed ? "You have changes that are not saved." : "Everything is saved."}</p>
        <button type="button" disabled={busy || same(menu, usual)} onClick={() => setMenu(usual)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Usual order</button>
        <button type="button" disabled={busy || !changed} onClick={save} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500">{busy && <Loader2 size={15} className="animate-spin" />} Save</button>
      </div>
      {plain("At the top", "top")}
      <section className={box}>
        <h2 className="font-bold text-slate-900">Dropdowns</h2>
        <p className="mb-2 text-sm text-slate-600">Press &quot;Links&quot; to move the links inside a dropdown.</p>
        <ol className="divide-y divide-slate-100">{menu.categories.map((c, i) => (
          <li key={c.title}>
            <Row name={c.title} icon={c.icon} at={i} of={menu.categories.length} move={(to) => setMenu({ ...menu, categories: moveTo(menu.categories, i, to) })}>
              {c.items.length > 1 && <button type="button" aria-expanded={open === c.title} aria-label={`Links in ${c.title}`} onClick={() => setOpen(open === c.title ? "" : c.title)} className="flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">Links <ChevronDown size={15} className={open === c.title ? "rotate-180" : ""} /></button>}
            </Row>
            {open === c.title && <div className="mb-3 rounded-xl bg-slate-50 px-3 py-1.5 sm:ml-7">{c.items.map((l, j) => <Row key={l.href} name={l.name} icon={l.icon} at={j} of={c.items.length} move={(to) => setMenu({ ...menu, categories: menu.categories.map((x) => (x.title === c.title ? { ...x, items: moveTo(c.items, j, to) } : x)) })} />)}</div>}
          </li>
        ))}</ol>
      </section>
      {plain("At the bottom (Account)", "bottom")}
    </div>
  );
}
