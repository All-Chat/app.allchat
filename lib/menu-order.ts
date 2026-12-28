/**
 * The order of the menu, chosen in Admin Panel → Setup → Menu order, for everybody. Only the place changes: names and
 * locks stay as they are, and a link always stays in its own dropdown.
 */
export type MenuOrder = { categories: string[]; links: Record<string, string[]>; top: string[]; bottom: string[] };
type Link = { href: string };
type Menu<L extends Link, C extends { title: string; items: L[] }> = { top: L[]; categories: C[]; bottom: L[] };

/**
 * Sorts by the saved order. Something new that nobody gave a place yet comes right after its neighbour of the usual
 * order, so a new feature never lands in a strange place or disappears.
 */
export function inOrder<T>(usual: T[], saved: string[] | undefined, key: (x: T) => string): T[] {
  if (!saved?.length) return usual;
  const out = [...new Set(saved)].map((k) => usual.find((x) => key(x) === k)).filter((x): x is T => x !== undefined);
  usual.forEach((x, i) => {
    if (out.includes(x)) return;
    out.splice(i ? out.indexOf(usual[i - 1]) + 1 : 0, 0, x);
  });
  return out;
}
export function orderedMenu<L extends Link, C extends { title: string; items: L[] }>(usual: Menu<L, C>, o?: MenuOrder | null): Menu<L, C> {
  // An order saved before Telegram moved to "Social Accounts" still has it below Customer Support
  const cats = o?.categories?.filter((t, i, all) => !(t === "Telegram" && all[i - 1] === "Customer Support"));
  const links = (list: L[], saved?: string[]) => inOrder(list, saved, (l) => l.href);
  return {
    top: links(usual.top, o?.top), bottom: links(usual.bottom, o?.bottom),
    categories: inOrder(usual.categories, cats, (c) => c.title).map((c) => ({ ...c, items: links(c.items, o?.links?.[c.title]) })),
  };
}
/** What is saved: only names and addresses that exist in the menu */
export function cleanOrder(b: unknown, usual: Menu<Link, { title: string; items: Link[] }>): MenuOrder {
  const x = (b && typeof b === "object" ? b : {}) as Partial<MenuOrder>;
  const pick = (v: unknown, known: string[]) => (Array.isArray(v) ? [...new Set(v.filter((k): k is string => known.includes(k)))] : []);
  const hrefs = (l: Link[]) => l.map((i) => i.href);
  return {
    top: pick(x.top, hrefs(usual.top)), bottom: pick(x.bottom, hrefs(usual.bottom)), categories: pick(x.categories, usual.categories.map((c) => c.title)),
    links: Object.fromEntries(usual.categories.map((c): [string, string[]] => [c.title, pick(x.links?.[c.title], hrefs(c.items))]).filter(([, l]) => l.length)),
  };
}
/** Moves one entry to another place (0 = first) */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  const out = [...list], [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, x);
  return out;
}
