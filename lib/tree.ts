/** A flat list of accounts as a tree. `parent` gives the id above; unknown parents make it a top item. */
export type Node<T> = { item: T; id: string; depth: number; children: Node<T>[]; below: number };

export function toTree<T>(items: T[], id: (x: T) => string, parent: (x: T) => string | null): Node<T>[] {
  const nodes = new Map(items.map((x) => [id(x), { item: x, id: id(x), depth: 0, children: [], below: 0 } as Node<T>]));
  const top: Node<T>[] = [];
  for (const n of nodes.values()) {
    const up = parent(n.item);
    const above = up && up !== n.id ? nodes.get(up) : undefined;
    (above ? above.children : top).push(n);
  }
  const finish = (n: Node<T>, depth: number): number => {
    n.depth = depth;
    n.below = n.children.reduce((sum, c) => sum + 1 + finish(c, depth + 1), 0);
    return n.below;
  };
  top.forEach((n) => finish(n, 0));
  return top;
}

/** The rows to draw, top to bottom, with the children of open items only. */
export const visibleRows = <T,>(nodes: Node<T>[], isOpen: (id: string) => boolean): Node<T>[] => nodes.flatMap((n) => [n, ...(isOpen(n.id) ? visibleRows(n.children, isOpen) : [])]);

/** Names from the top down to the item above this one: ["rahul", "amit"] */
export function namesAbove<T>(items: T[], x: T, id: (x: T) => string, parent: (x: T) => string | null, name: (x: T) => string): string[] {
  const byId = new Map(items.map((i) => [id(i), i]));
  const out: string[] = [];
  let up = parent(x);
  for (let i = 0; up && i < 100; i++) {
    const p = byId.get(up);
    if (!p) break;
    out.unshift(name(p));
    up = parent(p);
  }
  return out;
}
