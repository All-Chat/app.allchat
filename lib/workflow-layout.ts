/**
 * Puts the steps of a workflow in order: from left to right, each step beside the one it comes from.
 * Uses the real size of every box, so nothing overlaps. Steps that are not connected go underneath.
 */
export type Box = { id: string; width: number; height: number };
export type Line = { source: string; target: string; sourceHandle?: string | null };
const GAP_X = 110, GAP_Y = 50;

/** `order`: the outputs of a step from top to bottom, so lines don't cross */
export function tidy(boxes: Box[], lines: Line[], start: string, order: (id: string) => string[] = () => []): Record<string, { x: number; y: number }> {
  const box = new Map(boxes.map((b) => [b.id, b]));
  const out = new Map<string, string[]>();
  for (const b of boxes) {
    const o = order(b.id), rank = (l: Line) => { const i = o.indexOf(l.sourceHandle || ""); return i < 0 ? o.length : i; };
    out.set(b.id, lines.filter((l) => l.source === b.id && l.target !== b.id && box.has(l.target)).sort((a, c) => rank(a) - rank(c)).map((l) => l.target));
  }
  const pos: Record<string, { x: number; y: number }> = {};
  const seen = new Set<string>();
  let top = 0;

  const draw = (root: string) => {
    // Nearest first: a step that is reached twice stands beside the first one, and loops end
    const kids = new Map<string, string[]>(), level = new Map([[root, 0]]), queue = [root];
    seen.add(root);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i], mine: string[] = [];
      for (const t of out.get(id)!) if (!seen.has(t)) { seen.add(t); level.set(t, level.get(id)! + 1); mine.push(t); queue.push(t); }
      kids.set(id, mine);
    }
    const wide: number[] = [];
    for (const id of queue) wide[level.get(id)!] = Math.max(wide[level.get(id)!] || 0, box.get(id)!.width);
    const x = wide.map((_, i) => wide.slice(0, i).reduce((a, w) => a + w + GAP_X, 0));
    // How much height a step needs together with everything after it (last ones first, no recursion)
    const need = new Map<string, number>(), under = (id: string) => kids.get(id)!.reduce((a, k) => a + need.get(k)!, 0) + GAP_Y * Math.max(0, kids.get(id)!.length - 1);
    for (const id of [...queue].reverse()) need.set(id, Math.max(box.get(id)!.height, under(id)));
    const from = new Map([[root, top]]);
    for (const id of queue) {
      const y = from.get(id)!, all = need.get(id)!;
      pos[id] = { x: x[level.get(id)!], y: Math.round(y + (all - box.get(id)!.height) / 2) };
      let next = y + (all - under(id)) / 2;
      for (const k of kids.get(id)!) { from.set(k, next); next += need.get(k)! + GAP_Y; }
    }
    top += need.get(root)! + GAP_Y * 2;
  };

  if (box.has(start)) draw(start);
  const hasInput = new Set(lines.filter((l) => l.source !== l.target).map((l) => l.target));
  for (const b of boxes) if (!seen.has(b.id) && !hasInput.has(b.id)) draw(b.id);
  for (const b of boxes) if (!seen.has(b.id)) draw(b.id);
  return pos;
}
