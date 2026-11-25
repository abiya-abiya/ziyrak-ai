/* The inspector's desk: an interactive radial board.
   Drag cards, cut or draw strings, confirm or reject, re-root, add notes, reset.
   Layout state lives in localStorage per board; decisions and citations go through the API. */
import "@xyflow/react/dist/style.css";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import type { Connection, Edge, Node, NodeMouseHandler } from "@xyflow/react";
import clsx from "clsx";
import { Maximize2, Minimize2, RotateCcw, StickyNote } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { Decision } from "../../lib/types";
import { Girih } from "../fx";
import { DeskContext } from "./context";
import type { DeskActions } from "./context";
import { deskEdgeTypes } from "./edges";
import type { DeskEdgeData } from "./edges";
import { NODE_SIZE, deskNodeTypes } from "./nodes";
import { lineage, radialFrom, radialTree, ringRadii, sectors } from "./tree";
import type { TreeNode } from "./tree";

type DeskEdge = Edge<DeskEdgeData>;
const fitOptions = { padding: "8%", maxZoom: 1, duration: 450 } as const;
type Filter = "all" | "pending" | "confirmed" | "rejected";

interface Stored {
  positions: Record<string, { x: number; y: number }>;
  notes: { id: string; text: string; x: number; y: number }[];
  noteEdges: { id: string; source: string; target: string }[];
  root: string | null;
  collapsed: string[] | null;
}

const EMPTY: Stored = { positions: {}, notes: [], noteEdges: [], root: null, collapsed: null };

function load(key: string): Stored {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return EMPTY;
}

function descendants(tree: TreeNode, id: string): string[] {
  const find = (n: TreeNode): TreeNode | null => (n.id === id ? n : (n.children ?? []).map(find).find(Boolean) ?? null);
  const start = find(tree);
  const out: string[] = [];
  const walk = (n: TreeNode) => n.children?.forEach((c) => (out.push(c.id), walk(c)));
  if (start) walk(start);
  return out;
}

export interface DeskProps {
  storageKey: string;
  rootId: string;
  nodes: Node[];
  edges: DeskEdge[];
  ringLabels: string[];
  radii?: number[];
  defaultCollapsed?: string[];
  title?: string;
  className?: string;
  decisionOf?: (nodeId: string) => Decision | null;
  onDecide?: (nodeId: string, decision: Decision) => void;
  onCutEdge?: (edge: DeskEdge) => void;
  onConnectNodes?: (source: string, target: string) => void;
  onOpenNode?: (nodeId: string) => void;
  onSelectNode?: (nodeId: string | null) => void;
  focusId?: string | null;
  busy?: Set<string>;
  children?: ReactNode;
}

function DeskInner(props: DeskProps) {
  const { storageKey, rootId, nodes: baseNodes, edges: baseEdges } = props;
  // arrays and callbacks from the parent are often new on every render: key them by value
  const radiiKey = (props.radii ?? [360, 720, 1040]).join(",");
  const labelsKey = props.ringLabels.join("|");
  const collapsedKey = (props.defaultCollapsed ?? []).join("|");
  const radii = useMemo(() => radiiKey.split(",").map(Number), [radiiKey]);
  const ringLabels = useMemo(() => labelsKey.split("|"), [labelsKey]);
  const defaultCollapsed = useMemo(() => (collapsedKey ? collapsedKey.split("|") : []), [collapsedKey]);
  const decisionRef = useRef(props.decisionOf);
  decisionRef.current = props.decisionOf;
  const decisionOf = (id: string) => decisionRef.current?.(id) ?? null;
  const flow = useReactFlow();
  const ready = useNodesInitialized();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [stored, setStored] = useState<Stored>(() => load(storageKey));
  const [filter, setFilter] = useState<Filter>("all");
  const [focusMode, setFocusMode] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [animating, setAnimating] = useState(false);
  const [fitToken, setFitToken] = useState(0);

  useEffect(() => setStored(load(storageKey)), [storageKey]);
  const save = useCallback(
    (next: Stored) => {
      setStored(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* storage full or unavailable */
      }
    },
    [storageKey],
  );
  const animate = () => {
    setAnimating(true);
    setTimeout(() => setAnimating(false), 750);
  };

  const collapsed = useMemo(() => new Set(stored.collapsed ?? defaultCollapsed), [stored.collapsed, defaultCollapsed]);
  const allIds = useMemo(() => new Set([...baseNodes.map((n) => n.id), ...stored.notes.map((n) => n.id)]), [baseNodes, stored.notes]);
  const root = stored.root && allIds.has(stored.root) ? stored.root : rootId;

  // strings: base + inspector notes
  const allEdgesRef = useRef<DeskEdge[]>([]);
  const allEdges: DeskEdge[] = useMemo(
    () => [
      ...baseEdges,
      ...stored.noteEdges
        .filter((e) => allIds.has(e.source) && allIds.has(e.target))
        .map((e) => ({ ...e, type: "desk", data: { tone: "note", dashed: true, cuttable: true } as DeskEdgeData })),
    ],
    [baseEdges, stored.noteEdges, allIds],
  );
  allEdgesRef.current = allEdges;

  // collapse: hide descendants (in the default tree) of collapsed cards
  const isWeak = useCallback((id: string) => !!allEdgesRef.current.find((e) => e.id === id)?.data?.dashed, []);
  const defaultTree = useMemo(() => radialFrom(rootId, baseEdges, isWeak), [rootId, baseEdges, isWeak]);
  const { hidden, hiddenCount } = useMemo(() => {
    const h = new Set<string>();
    const counts: Record<string, number> = {};
    for (const id of collapsed) {
      const d = descendants(defaultTree, id);
      counts[id] = d.length;
      d.forEach((x) => h.add(x));
    }
    return { hidden: h, hiddenCount: counts };
  }, [collapsed, defaultTree]);

  const visibleEdges = useMemo(() => allEdges.filter((e) => !hidden.has(e.source) && !hidden.has(e.target)), [allEdges, hidden]);

  const sizeOf = useMemo(() => {
    const types = new Map(baseNodes.map((n) => [n.id, n.type ?? ""]));
    return (id: string) => NODE_SIZE[types.get(id) ?? "note"] ?? NODE_SIZE.note;
  }, [baseNodes]);

  // radial layout from the current root
  const { layout, rings } = useMemo(() => {
    const tree = radialFrom(root, visibleEdges.map((e) => ({ id: e.id, source: e.source, target: e.target })), isWeak);
    const sized = ringRadii(sectors(tree), radii, sizeOf);
    return { layout: radialTree(tree, sized), rings: sized };
  }, [root, visibleEdges, radii, isWeak, sizeOf]);

  const lit = useMemo(() => (selected ? lineage(root, visibleEdges, selected) : new Set<string>()), [selected, root, visibleEdges]);

  const matches = useCallback(
    (id: string) => {
      if (filter === "all" || !decisionRef.current) return true;
      const d = decisionRef.current(id);
      return d === null ? true : d === filter;
    },
    // baseNodes changes whenever decisions change, so the filter re-applies then
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filter, baseNodes],
  );

  const layoutNodes: Node[] = useMemo(() => {
    const out: Node[] = [];
    const centre = layout[root] ?? { x: 0, y: 0 };
    const maxR = Math.max(0, ...rings) + 60;
    if (rings.length) out.push({
      id: "__rings",
      type: "rings",
      position: { x: centre.x - maxR, y: centre.y - maxR },
      // ring names only describe the default tree; a re-rooted desk keeps unnamed orbits
      data: { radii: rings, labels: root === rootId ? ringLabels : [] },
      draggable: false,
      selectable: false,
      focusable: false,
      zIndex: -1,
      style: { pointerEvents: "none" },
    });
    const place = (n: Node, i: number) => {
      const size = NODE_SIZE[n.type ?? ""] ?? { w: 220, h: 100 };
      const p = layout[n.id];
      const fallback = { x: centre.x + 420 + (i % 3) * 230, y: centre.y - 420 + Math.floor(i / 3) * 140 };
      return stored.positions[n.id] ?? (p ? { x: p.x - size.w / 2, y: p.y - size.h / 2 } : fallback);
    };
    baseNodes.forEach((n, i) => {
      if (hidden.has(n.id)) return;
      out.push({ ...n, position: place(n, i), className: clsx(n.className, !matches(n.id) && "desk-dim") });
    });
    stored.notes.forEach((note) => {
      out.push({ id: note.id, type: "note", position: { x: note.x, y: note.y }, data: { text: note.text } });
    });
    return out;
  }, [baseNodes, stored, layout, rings, hidden, root, rootId, ringLabels, matches]);

  const layoutEdges: DeskEdge[] = useMemo(
    () =>
      visibleEdges.map((e) => ({
        ...e,
        type: "desk",
        data: {
          ...(e.data as DeskEdgeData),
          active: lit.has(e.id),
          dim: !matches(e.source) || !matches(e.target),
        },
      })),
    [visibleEdges, lit, matches],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(layoutNodes);
  const cards = useMemo(() => nodes.filter((n) => n.type !== "rings").map((n) => ({ id: n.id })), [nodes]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<DeskEdge>(layoutEdges);
  useEffect(() => {
    setNodes((prev) => {
      const sel = new Set(prev.filter((p) => p.selected).map((p) => p.id));
      return layoutNodes.map((n) => (sel.has(n.id) ? { ...n, selected: true } : n));
    });
  }, [layoutNodes, setNodes]);
  useEffect(() => {
    setEdges((prev) => {
      const sel = new Set(prev.filter((p) => p.selected).map((p) => p.id));
      return layoutEdges.map((e) => (sel.has(e.id) ? { ...e, selected: true } : e));
    });
  }, [layoutEdges, setEdges]);

  // fit on first data, on re-root and on reset (not on every refresh: the inspector keeps their view)
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => flow.fitView({ ...fitOptions, nodes: flow.getNodes().filter((n) => n.type !== "rings") }), 120);
    return () => clearTimeout(t);
  }, [ready, root, fitToken, flow]);

  // full-screen desk: lock the page behind it and refit to the new size
  useEffect(() => {
    if (!focusMode) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [focusMode]);
  const toggleFocus = () => {
    setFocusMode((f) => !f);
    setFitToken((t) => t + 1);
  };

  useEffect(() => {
    if (!props.focusId) return;
    const n = flow.getNode(props.focusId);
    if (!n) return;
    setSelected(props.focusId);
    const w = n.measured?.width ?? 240;
    const h = n.measured?.height ?? 110;
    flow.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: Math.max(flow.getZoom(), 0.7), duration: 550 });
  }, [props.focusId, flow]);

  const cutEdge = useCallback(
    (edgeId: string) => {
      const note = stored.noteEdges.find((e) => e.id === edgeId);
      if (note) {
        save({ ...stored, noteEdges: stored.noteEdges.filter((e) => e.id !== edgeId) });
        toast.success("Ip uzildi");
        return;
      }
      const edge = allEdges.find((e) => e.id === edgeId);
      if (edge?.data?.cuttable && props.onCutEdge) props.onCutEdge(edge);
    },
    [stored, save, allEdges, props],
  );

  // Delete / Backspace cuts the selected string
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
        setFitToken((t) => t + 1);
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const sel = edges.find((x) => x.selected);
      if (sel?.data?.cuttable) {
        e.preventDefault();
        cutEdge(sel.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [edges, cutEdge, focusMode]);

  const actions: DeskActions = {
    rootId: root,
    selectedId: selected,
    collapsed,
    hiddenCount,
    busy: props.busy ?? new Set(),
    decide: props.onDecide,
    openNode: props.onOpenNode,
    makeRoot: (id) => {
      const tree = radialFrom(id, visibleEdges, isWeak);
      if (!tree.children?.length) {
        toast.info("Bu karta hali heç narsaga ulanmagan");
        return;
      }
      animate();
      save({ ...stored, root: id, positions: {} });
    },
    toggleCollapse: (id) => {
      const next = new Set(collapsed);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      animate();
      save({ ...stored, collapsed: [...next] });
      setFitToken((t) => t + 1);
    },
    cutEdge,
    updateNote: (id, text) => save({ ...stored, notes: stored.notes.map((n) => (n.id === id ? { ...n, text } : n)) }),
    removeNote: (id) =>
      save({
        ...stored,
        notes: stored.notes.filter((n) => n.id !== id),
        noteEdges: stored.noteEdges.filter((e) => e.source !== id && e.target !== id),
      }),
  };

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    const isNote = (id: string) => stored.notes.some((n) => n.id === id);
    if (isNote(c.source) || isNote(c.target)) {
      const id = `ne-${c.source}-${c.target}`;
      if (stored.noteEdges.some((e) => e.id === id)) return;
      save({ ...stored, noteEdges: [...stored.noteEdges, { id, source: c.source, target: c.target }] });
      return;
    }
    props.onConnectNodes?.(c.source, c.target);
  };

  const addNote = () => {
    const box = wrapRef.current?.getBoundingClientRect();
    const step = (stored.notes.length % 6) * 28;
    const p = flow.screenToFlowPosition({
      x: (box?.left ?? 0) + (box?.width ?? 800) * 0.68 + step,
      y: (box?.top ?? 0) + (box?.height ?? 600) * 0.3 + step,
    });
    const id = `note-${Date.now()}`;
    save({ ...stored, notes: [...stored.notes, { id, text: "Izoh: tekşiriş kerak", x: p.x - 105, y: p.y - 48 }] });
  };

  const reset = () => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    animate();
    setStored(EMPTY);
    setFitToken((t) => t + 1);
    toast.success("Iş stoli asl holiga qaytdi");
  };

  const onNodeClick: NodeMouseHandler = (_, n) => {
    if (n.id === "__rings") return;
    setSelected(n.id);
    props.onSelectNode?.(n.id);
  };

  const filters: [Filter, string, string][] = [
    ["all", "Hammasi", "bg-white"],
    ["pending", "Kutilmoqda", "bg-amber-bar"],
    ["confirmed", "Tasdiqlangan", "bg-verdict-green"],
    ["rejected", "Rad etilgan", "bg-verdict-red"],
  ];

  return (
    <DeskContext.Provider value={actions}>
      <div
        ref={wrapRef}
        className={clsx(
          "desk-canvas overflow-hidden",
          animating && "desk-animating",
          focusMode ? "fixed inset-0 z-[70] rounded-none" : clsx("relative rounded-[var(--radius-panel)] ring-1 ring-black/10", props.className),
        )}
      >
        <Girih opacity={0.05} />
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStop={(_, n) => {
            if (n.id === "__rings") return;
            if (n.type === "note") {
              save({ ...stored, notes: stored.notes.map((x) => (x.id === n.id ? { ...x, x: n.position.x, y: n.position.y } : x)) });
            } else save({ ...stored, positions: { ...stored.positions, [n.id]: n.position } });
          }}
          onNodeClick={onNodeClick}
          onEdgeClick={() => setSelected(null)}
          onPaneClick={() => {
            setSelected(null);
            props.onSelectNode?.(null);
          }}
          onConnect={onConnect}
          nodeTypes={deskNodeTypes}
          edgeTypes={deskEdgeTypes}
          deleteKeyCode={null}
          minZoom={0.12}
          maxZoom={1.8}
          proOptions={{ hideAttribution: true }}
          connectionRadius={40}
          connectionLineStyle={{ stroke: "#ffd86b", strokeWidth: 2.5, strokeDasharray: "6 6" }}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.4} color="rgba(255,255,255,0.10)" />
          <Panel position="top-left" className="!m-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={reset} className="desk-tool">
              <RotateCcw className="size-4" aria-hidden /> Asl holga
            </button>
            <button type="button" onClick={addNote} className="desk-tool">
              <StickyNote className="size-4" aria-hidden /> Izoh
            </button>
            <div className="flex items-center gap-1 rounded-full bg-night/80 p-1 ring-1 ring-white/15 backdrop-blur" role="group" aria-label="Filtr">
              {filters.map(([key, label, dot]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  aria-pressed={filter === key}
                  className={clsx(
                    "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold transition-colors",
                    filter === key ? "bg-white text-night" : "text-white/75 hover:text-white",
                  )}
                >
                  <span className={clsx("size-2 rounded-full", dot)} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={toggleFocus} className="desk-tool">
              {focusMode ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
              {focusMode ? "Kiçraytiriş" : "Iş stoli"}
            </button>
          </Panel>
          {focusMode && props.title && (
            <Panel position="top-center" className="!mt-16 rounded-full bg-night/80 px-4 py-1.5 text-[13.5px] font-semibold text-white ring-1 ring-white/15 backdrop-blur">
              {props.title}
            </Panel>
          )}
          <Panel position="bottom-center" className="!mb-3 hidden rounded-full bg-night/80 px-4 py-1.5 text-[12px] text-white/75 ring-1 ring-white/15 backdrop-blur lg:block">
            Kartani tanlang: tepasida amallar çiqadi. Ipni tanlab, qayçi bilan uzing. Yangi ip: karta çetidagi sariq nuqtadan torting.
          </Panel>
          <Panel position="top-right" className="pointer-events-none !m-3 hidden flex-col gap-1.5 rounded-[12px] bg-night/70 p-3 text-[11.5px] text-white/80 ring-1 ring-white/15 backdrop-blur md:flex">
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-6 rounded bg-verdict-green" /> Tasdiqlangan
            </span>
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-6 rounded bg-verdict-red" /> Rad etilgan
            </span>
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-6 rounded bg-[#ff6b5e]" /> Kutilmoqda, yuqori
            </span>
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-6 rounded bg-[#f5a623]" /> Kutilmoqda, örta
            </span>
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-6 rounded border-t-2 border-dashed border-saffron" /> Izoh ipi
            </span>
          </Panel>
          <Controls showInteractive={false} position="bottom-left" fitViewOptions={{ ...fitOptions, nodes: cards }} />
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            nodeColor={(n) =>
              n.type === "rings"
                ? "transparent"
                : n.type === "law"
                  ? "#2a52b0"
                  : n.type === "note"
                    ? "#ffe58f"
                    : n.type === "clause"
                      ? decisionOf(n.id) === "confirmed"
                        ? "#22c55e"
                        : decisionOf(n.id) === "rejected"
                          ? "#ef4444"
                          : "#ff6b5e"
                      : "#e8eefa"
            }
            maskColor="rgba(10,20,48,0.6)"
          />
        </ReactFlow>
        {props.children}
      </div>
    </DeskContext.Provider>
  );
}

export function Desk(props: DeskProps) {
  return (
    <ReactFlowProvider>
      <DeskInner {...props} />
    </ReactFlowProvider>
  );
}
