/* Radial tree layout for the inspector's desk.
   The root sits at the origin; every depth gets its own ring; a node's sector is
   proportional to the number of leaves under it, so busy branches get more room. */

export interface TreeNode {
  id: string;
  children?: TreeNode[];
  /** the string (edge id) this card was reached by from its parent */
  via?: string;
}

export interface Placed {
  x: number;
  y: number;
  depth: number;
  /** degrees, 0 = up, clockwise */
  angle: number;
}

export interface SimpleEdge {
  id: string;
  source: string;
  target: string;
}

function leaves(n: TreeNode): number {
  return n.children?.length ? n.children.reduce((s, c) => s + leaves(c), 0) : 1;
}

export interface Sector {
  /** degrees, 0 = up, clockwise */
  angle: number;
  width: number;
  depth: number;
}

/** Angular sector of every node. Sectors are leaf-weighted; below the root no branch fans wider
    than `fan` degrees, so a lone child's cards hang around it instead of wrapping the root. */
export function sectors(root: TreeNode, fan = 220, start = 0, span = 360): Record<string, Sector> {
  const out: Record<string, Sector> = { [root.id]: { angle: start + span / 2, width: span, depth: 0 } };
  const walk = (node: TreeNode, from: number, width: number, depth: number) => {
    const kids = node.children ?? [];
    const total = kids.reduce((s, c) => s + leaves(c), 0);
    let cursor = from;
    for (const child of kids) {
      const w = (leaves(child) / total) * width;
      const angle = cursor + w / 2;
      out[child.id] = { angle, width: w, depth: depth + 1 };
      const fw = Math.min(w, fan);
      walk(child, angle - fw / 2, fw, depth + 1);
      cursor += w;
    }
  };
  walk(root, start, span, 0);
  return out;
}

const givenRadius = (radii: number[], ring: number) =>
  radii[Math.min(ring, radii.length - 1)] + Math.max(0, ring - radii.length + 1) * 260;

export type SizeOf = (id: string) => { w: number; h: number };

/** Radius of every ring (index 0 holds the root's children): at least the given radius, a clear
    gap past the ring inside it, and enough arc for every card. A card needs its own extent along
    the ring: its width near the top and bottom, where neighbours sit side by side, and its height
    at the sides, where they stack. */
export function ringRadii(
  sec: Record<string, Sector>,
  radii: number[],
  size: SizeOf = () => ({ w: 230, h: 230 }),
  gap = 300,
  margin = 24,
): number[] {
  const need: number[] = [];
  for (const [id, s] of Object.entries(sec)) {
    if (!s.depth) continue;
    const { w, h } = size(id);
    const t = (s.angle * Math.PI) / 180;
    const along = w * Math.abs(Math.cos(t)) + h * Math.abs(Math.sin(t)) + margin;
    need[s.depth - 1] = Math.max(need[s.depth - 1] ?? 0, along / ((s.width * Math.PI) / 180));
  }
  const out: number[] = [];
  for (let i = 0; i < need.length; i++) {
    out.push(Math.ceil(Math.max(givenRadius(radii, i), i ? out[i - 1] + gap : 0, need[i])));
  }
  return out;
}

export function radialTree(root: TreeNode, radii: number[], start = 0, span = 360, fan = 220): Record<string, Placed> {
  const out: Record<string, Placed> = {};
  for (const [id, s] of Object.entries(sectors(root, fan, start, span))) {
    const r = s.depth ? givenRadius(radii, s.depth - 1) : 0;
    const rad = ((s.angle - 90) * Math.PI) / 180;
    out[id] = s.depth
      ? { x: r * Math.cos(rad), y: r * Math.sin(rad), depth: s.depth, angle: s.angle }
      : { x: 0, y: 0, depth: 0, angle: s.angle };
  }
  return out;
}

export interface TidyOptions {
  size: SizeOf;
  /** space between neighbouring subtrees */
  gapX?: number;
  /** space between a card and the row of its children */
  gapY?: number;
  /** a parent with more leaf children than this lays them out in rows */
  gridAfter?: number;
}

/** Top-down tree: the root on top, each parent centred over its children, subtrees side by side
    without overlap. A crowd of leaves under one parent wraps into rows. Returns card centres. */
export function tidyTree(root: TreeNode, opts: TidyOptions): Record<string, { x: number; y: number }> {
  const { size } = opts;
  const gapX = opts.gapX ?? 40;
  const gapY = opts.gapY ?? 90;
  const cols = opts.gridAfter ?? 6;
  const kidsOf = (n: TreeNode) => n.children ?? [];
  const isGrid = (n: TreeNode) => kidsOf(n).length > cols && kidsOf(n).every((c) => !kidsOf(c).length);
  const cell = (n: TreeNode) => ({
    w: Math.max(...kidsOf(n).map((c) => size(c.id).w)),
    h: Math.max(...kidsOf(n).map((c) => size(c.id).h)),
  });
  const width = new Map<string, number>();
  const measure = (n: TreeNode): number => {
    const kids = kidsOf(n);
    let w = size(n.id).w;
    if (isGrid(n)) w = Math.max(w, cols * cell(n).w + (cols - 1) * gapX);
    else if (kids.length) w = Math.max(w, kids.reduce((sum, c) => sum + measure(c), 0) + gapX * (kids.length - 1));
    width.set(n.id, w);
    return w;
  };
  measure(root);

  const out: Record<string, { x: number; y: number }> = {};
  const place = (n: TreeNode, left: number, top: number) => {
    const w = width.get(n.id)!;
    const { h } = size(n.id);
    const cx = left + w / 2;
    out[n.id] = { x: cx, y: top + h / 2 };
    const kids = kidsOf(n);
    const childTop = top + h + gapY;
    if (isGrid(n)) {
      const c = cell(n);
      kids.forEach((k, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, kids.length - row * cols);
        const x0 = cx - (inRow * c.w + (inRow - 1) * gapX) / 2;
        out[k.id] = { x: x0 + (i % cols) * (c.w + gapX) + c.w / 2, y: childTop + row * (c.h + gapY / 2) + c.h / 2 };
      });
      return;
    }
    const total = kids.reduce((sum, k) => sum + width.get(k.id)!, 0) + gapX * Math.max(0, kids.length - 1);
    let x = cx - total / 2;
    for (const k of kids) {
      place(k, x, childTop);
      x += width.get(k.id)! + gapX;
    }
  };
  place(root, -width.get(root.id)! / 2, -size(root.id).h / 2);
  return out;
}

/** Spanning tree (breadth first) of everything reachable from `rootId`, ignoring edge direction.
    Strong edges are followed first; weak edges (a clause's second law, a note string) only pick
    up what the strong edges cannot reach, so every card sits under its main parent. */
export function radialFrom(rootId: string, edges: SimpleEdge[], isWeak: (edgeId: string) => boolean = () => false): TreeNode {
  const adjacency = (weak: boolean) => {
    const adj = new Map<string, { to: string; edge: string }[]>();
    for (const e of edges) {
      if (!weak && isWeak(e.id)) continue;
      adj.set(e.source, [...(adj.get(e.source) ?? []), { to: e.target, edge: e.id }]);
      adj.set(e.target, [...(adj.get(e.target) ?? []), { to: e.source, edge: e.id }]);
    }
    return adj;
  };
  const root: TreeNode = { id: rootId, children: [] };
  const seen = new Set([rootId]);
  const byId = new Map([[rootId, root]]);
  const bfs = (adj: Map<string, { to: string; edge: string }[]>, start: TreeNode[]) => {
    const queue = [...start];
    while (queue.length) {
      const node = queue.shift()!;
      for (const { to: next, edge } of adj.get(node.id) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        const child: TreeNode = { id: next, children: [], via: edge };
        node.children!.push(child);
        byId.set(next, child);
        queue.push(child);
      }
    }
  };
  bfs(adjacency(false), [root]);
  bfs(adjacency(true), [...byId.values()]);
  return root;
}

/** Edges on the path from `id` back to `rootId` (breadth-first parents). */
export function lineage(rootId: string, edges: SimpleEdge[], id: string): Set<string> {
  const adj = new Map<string, { to: string; edge: string }[]>();
  for (const e of edges) {
    adj.set(e.source, [...(adj.get(e.source) ?? []), { to: e.target, edge: e.id }]);
    adj.set(e.target, [...(adj.get(e.target) ?? []), { to: e.source, edge: e.id }]);
  }
  const parent = new Map<string, { from: string; edge: string }>();
  const seen = new Set([rootId]);
  const queue = [rootId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const { to, edge } of adj.get(cur) ?? []) {
      if (seen.has(to)) continue;
      seen.add(to);
      parent.set(to, { from: cur, edge });
      queue.push(to);
    }
  }
  const path = new Set<string>();
  let cur = id;
  while (parent.has(cur)) {
    const p = parent.get(cur)!;
    path.add(p.edge);
    cur = p.from;
  }
  return path;
}

export function mergePositions<T extends { id: string; position: { x: number; y: number } }>(
  base: T[],
  stored: Record<string, { x: number; y: number }>,
): T[] {
  return base.map((n) => (stored[n.id] ? { ...n, position: stored[n.id] } : n));
}
