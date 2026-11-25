/* The inspector's desk: an interactive board, as rings around a root or as a top-down tree.
   Drag cards, link any two cards, cut strings, confirm or reject, re-root, add notes, reset.
   Layout state lives in localStorage per board; decisions and citations go through the API. */
import "@xyflow/react/dist/style.css";
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import type { Connection, Edge, Node, NodeMouseHandler } from "@xyflow/react";
import clsx from "clsx";
import { ArrowDown, ArrowRight, CircleHelp, Link2, Maximize, Maximize2, Minimize, Minimize2, Minus, Network, Orbit, Plus, RotateCcw, StickyNote, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { toast } from "sonner";
import type { Decision } from "../../lib/types";
import { Girih } from "../fx";
import { DeskContext } from "./context";
import type { CutAt, DeskActions, DeskString } from "./context";
import { COLOR, deskEdgeTypes } from "./edges";
import type { DeskEdgeData } from "./edges";
import { NODE_SIZE, deskNodeTypes } from "./nodes";
import { lineage, radialFrom, radialTree, ringRadii, sectors, tidyTree } from "./tree";
import { wheelFactor, zoomAround } from "./zoom";
import type { TreeNode } from "./tree";

type DeskEdge = Edge<DeskEdgeData>;
const fitOptions = { padding: "8%", maxZoom: 1, duration: 450 } as const;
/** Below this zoom the cards switch to their big-type face (semantic zoom). */
const FAR_ZOOM = 0.55;
type Filter = "all" | "pending" | "confirmed" | "rejected";

interface Stored {
  positions: Record<string, { x: number; y: number }>;
  notes: { id: string; text: string; x: number; y: number }[];
  noteEdges: { id: string; source: string; target: string }[];
  root: string | null;
  collapsed: string[] | null;
  /** rings around the root, or a tree */
  mode?: "radial" | "tree";
  /** which way the tree grows: to the right (default) or down */
  treeDir?: "right" | "down";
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

/** Zoom controls with the current scale. It also tells the canvas its zoom: cards switch to their
    big-type face when far, and the labels of strings in focus keep a readable size. */
function ZoomBar({
  canvas,
  onFar,
  full,
  onFull,
  onZoom,
  onFit,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  onFar: (far: boolean) => void;
  full: boolean;
  onFull: () => void;
  onZoom: (dir: 1 | -1) => void;
  onFit: () => void;
}) {
  const { zoom } = useViewport();
  const far = zoom < FAR_ZOOM;
  // the canvas class list belongs to React, so "far" goes up as state rather than a DOM toggle
  useEffect(() => {
    onFar(far);
  }, [far, onFar]);
  useEffect(() => {
    canvas.current?.style.setProperty("--desk-zoom", String(zoom));
  }, [zoom, canvas]);
  return (
    <Panel position="bottom-left" className="!m-3 flex items-center gap-0.5 rounded-full bg-night/85 p-1 text-white ring-1 ring-white/15 backdrop-blur">
      <button type="button" className="desk-zoom" onClick={() => onZoom(-1)} aria-label="Kiçraytiriş" title="Kiçraytiriş (−)">
        <Minus className="size-4" aria-hidden />
      </button>
      <button type="button" className="desk-zoom w-14 text-[12.5px] font-semibold tabular-nums" onClick={onFit} title="Hammasini körsatiş (0)">
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="desk-zoom" onClick={() => onZoom(1)} aria-label="Kattalaştiriş" title="Kattalaştiriş (+)">
        <Plus className="size-4" aria-hidden />
      </button>
      <span className="mx-1 h-5 w-px bg-white/20" aria-hidden />
      <button type="button" className="desk-zoom desk-zoom-full" onClick={onFull} aria-label={full ? "Kiçraytiriş" : "Butun ekran"} title={full ? "Kiçraytiriş (Esc)" : "Butun ekran (F)"}>
        {full ? <Minimize className="size-[18px]" aria-hidden /> : <Maximize className="size-[18px]" aria-hidden />}
      </button>
    </Panel>
  );
}

const STRINGS: [string, string, boolean][] = [
  ["#22c55e", "Tasdiqlangan", false],
  ["#ef4444", "Rad etilgan", false],
  ["#ff6b5e", "Kutilmoqda: yuqori", false],
  ["#f5a623", "Kutilmoqda: örta", false],
  ["#7da2f0", "Kutilmoqda: past", false],
  ["rgba(255,255,255,0.55)", "Band keltirgan ikkinçi qonun", true],
  ["#ffd86b", "Qöl bilan ulangan ip (izoh yoki ikki karta)", true],
];

/** What the colours mean and how to work the desk. */
function HelpCard() {
  return (
    <div className="absolute right-0 top-full z-10 mt-2 w-[300px] rounded-[14px] bg-night/95 p-4 text-[12.5px] leading-snug text-white/85 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.8)] ring-1 ring-white/15 backdrop-blur">
      <p className="mb-2 text-[11.5px] font-semibold text-white/55">Iplar</p>
      <ul className="space-y-1.5">
        {STRINGS.map(([color, label, dashed]) => (
          <li key={label} className="flex items-center gap-2.5">
            <i className="w-7 shrink-0" style={{ borderTop: `2px ${dashed ? "dashed" : "solid"} ${color}` }} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
      <p className="mb-2 mt-4 text-[11.5px] font-semibold text-white/55">Boşqaruv</p>
      <ul className="space-y-1.5">
        <li>Kartani bosing: tepasida amallar çiqadi. Ikki marta bossangiz oçiladi.</li>
        <li>Ulaş: «Ulaş»ni bosing, keyin ikkinçi kartani. Yoki karta çetidagi sariq «+» dan torting. Band va qonun ulansa, modda tanlanadi.</li>
        <li>Ip: çiziq yoki undagi yozuvni bosing; kartadagi «Iplar» röyxatidan ham tanlaş va uziş mumkin.</li>
        <li>«Ildiz»: istalgan kartadan halqa yoki daraxt quriladi. Daraxt öngga yoyiladi, har avlod bir ustunda; sariq strelka uni pastga burib beradi.</li>
        <li>Ctrl + ğildirak, +/− yoki 0: kattalaştiriş va hammasini körsatiş.</li>
        <li>F yoki burçakdagi belgi: butun ekran. Esc: çiqiş.</li>
      </ul>
    </div>
  );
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
  /** a page turns some pairs into real citations; return true when it took the pair over */
  onConnectNodes?: (source: string, target: string) => boolean;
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
  const [wheelHint, setWheelHint] = useState(false);
  const [help, setHelp] = useState(false);
  const [far, setFar] = useState(false);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [cutAt, setCutAt] = useState<CutAt | null>(null);
  const hintTimer = useRef<number | undefined>(undefined);
  // camera rules: fit by itself only until the inspector moves the view; then only on request
  const auto = useRef(true);
  const fitPending = useRef(true);
  const boardPick = useRef<string | null>(null);
  // the wheel's soft glide; any other camera move (buttons, keys, fit, focus) stops it first
  const wheel = useRef<{ target: number; px: number; py: number; raf: number } | null>(null);
  const stopGlide = () => {
    if (wheel.current) cancelAnimationFrame(wheel.current.raf);
    wheel.current = null;
  };

  useEffect(() => {
    setStored(load(storageKey));
    auto.current = true;
  }, [storageKey]);
  useEffect(() => () => window.clearTimeout(hintTimer.current), []);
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
  // a clause hangs under its first law even when rejected (its strings are dashed then); only later laws
  // and the inspector's own strings are weak links for the layout
  const isWeak = useCallback((id: string) => {
    const d = allEdgesRef.current.find((e) => e.id === id)?.data;
    return !!d && (!!d.faint || d.tone === "note");
  }, []);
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

  // layout from the current root: rings around it, or a tree hanging from it
  const mode = stored.mode ?? "radial";
  const treeDir = stored.treeDir ?? "right";
  const { layout, rings, branches } = useMemo(() => {
    const tree = radialFrom(root, visibleEdges.map((e) => ({ id: e.id, source: e.source, target: e.target })), isWeak);
    const via = new Set<string>();
    const walk = (n: TreeNode) => {
      if (n.via) via.add(n.via);
      n.children?.forEach(walk);
    };
    walk(tree);
    if (mode === "tree") return { layout: tidyTree(tree, { size: sizeOf, direction: treeDir }), rings: [] as number[], branches: via };
    const sized = ringRadii(sectors(tree), radii, sizeOf);
    return { layout: radialTree(tree, sized), rings: sized, branches: via };
  }, [root, visibleEdges, radii, isWeak, sizeOf, mode, treeDir]);

  const titleOf = useMemo(() => {
    const names = new Map<string, string>();
    for (const n of baseNodes) {
      const d = n.data as Record<string, unknown>;
      names.set(
        n.id,
        n.type === "clause"
          ? `${d.number ? `${d.number}-band` : "Band"}: ${d.category}`
          : n.type === "company"
            ? String(d.name)
            : n.type === "doc"
              ? String(d.company)
              : String(d.title ?? n.id),
      );
    }
    for (const note of stored.notes) names.set(note.id, `Izoh: ${note.text}`);
    return (id: string) => names.get(id) ?? id;
  }, [baseNodes, stored.notes]);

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
      out.push({
        ...n,
        position: place(n, i),
        className: clsx(n.className, !matches(n.id) && "desk-dim", linkFrom === n.id && "desk-link-source"),
      });
    });
    stored.notes.forEach((note) => {
      out.push({
        id: note.id,
        type: "note",
        position: { x: note.x, y: note.y },
        data: { text: note.text },
        className: clsx(linkFrom === note.id && "desk-link-source"),
      });
    });
    return out;
  }, [baseNodes, stored, layout, rings, hidden, root, rootId, ringLabels, matches, linkFrom]);

  const layoutEdges: DeskEdge[] = useMemo(
    () =>
      visibleEdges.map((e) => ({
        ...e,
        type: "desk",
        data: {
          ...(e.data as DeskEdgeData),
          active: lit.has(e.id),
          dim: !matches(e.source) || !matches(e.target),
          shape: mode === "tree" && branches.has(e.id) ? (treeDir === "right" ? "elbow-right" : "elbow") : "curve",
        },
      })),
    [visibleEdges, lit, matches, mode, branches, treeDir],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(layoutNodes);
  const cards = useMemo(() => nodes.filter((n) => n.type !== "rings").map((n) => ({ id: n.id })), [nodes]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<DeskEdge>(layoutEdges);
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((p) => [p.id, p]));
      return layoutNodes.map((n) => {
        const p = old.get(n.id);
        return p ? { ...n, measured: p.measured, selected: p.selected } : n;
      });
    });
  }, [layoutNodes, setNodes]);
  useEffect(() => {
    setEdges((prev) => {
      const sel = new Set(prev.filter((p) => p.selected).map((p) => p.id));
      return layoutEdges.map((e) => (sel.has(e.id) ? { ...e, selected: true } : e));
    });
  }, [layoutEdges, setEdges]);

  // Fit when the board opens, when its set of cards changes before the inspector has moved the view,
  // and on re-root, reset, fold and full screen. Decisions, drags and citation edits keep the view.
  const idsKey = useMemo(() => layoutNodes.map((n) => n.id).join("|"), [layoutNodes]);
  useEffect(() => {
    if (auto.current) fitPending.current = true;
  }, [idsKey]);
  useEffect(() => {
    fitPending.current = true;
  }, [root, fitToken, storageKey]);
  useEffect(() => {
    if (!ready || !fitPending.current) return;
    const t = setTimeout(() => {
      fitPending.current = false;
      stopGlide();
      flow.fitView({ ...fitOptions, nodes: flow.getNodes().filter((n) => n.type !== "rings") });
    }, 140);
    return () => clearTimeout(t);
  }, [ready, root, fitToken, storageKey, idsKey, flow]);

  // full-screen desk: lock the page behind it and refit to the new size
  useEffect(() => {
    if (!focusMode) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [focusMode]);
  // full size: the browser's full screen when allowed (the page goes too, so dialogs and toasts stay
  // visible), and the fixed overlay either way
  const focusRef = useRef(focusMode);
  focusRef.current = focusMode;
  const setFocus = useCallback((on: boolean) => {
    setFocusMode(on);
    setFitToken((t) => t + 1);
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch(() => undefined);
    if (!on && document.fullscreenElement) document.exitFullscreen?.()?.catch(() => undefined);
  }, []);
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && focusRef.current) setFocusMode(false);
      setFitToken((t) => t + 1);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // a card picked outside the board (findings list, J/K keys) is brought into view; one picked on
  // the board is already in view, so the camera stays put
  useEffect(() => {
    if (!props.focusId) return;
    setSelected(props.focusId);
    if (boardPick.current === props.focusId) return;
    const n = flow.getNode(props.focusId);
    if (!n) return;
    const w = n.measured?.width ?? 240;
    const h = n.measured?.height ?? 110;
    const z = flow.getZoom();
    auto.current = false;
    stopGlide();
    flow.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: z < FAR_ZOOM ? 0.8 : z, duration: 500 });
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

  // Zoom steps add up: a quick second click starts from where the first one is heading, not from
  // the middle of its animation, and each step is a clear 35%.
  const zoomGoal = useRef<{ z: number; until: number } | null>(null);
  const stepZoom = useCallback(
    (dir: 1 | -1) => {
      const now = performance.now();
      const base = zoomGoal.current && now < zoomGoal.current.until ? zoomGoal.current.z : flow.getZoom();
      const z = Math.min(1.8, Math.max(0.1, base * (dir > 0 ? 1.35 : 1 / 1.35)));
      zoomGoal.current = { z, until: now + 240 };
      stopGlide();
      flow.zoomTo(z, { duration: 200 });
    },
    [flow],
  );

  // Delete / Backspace cuts the selected string
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "Escape" && linkFrom) {
        setLinkFrom(null);
        return;
      }
      if (e.key === "Escape" && help) {
        setHelp(false);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "0")) {
        e.preventDefault();
        if (e.key === "0") {
          stopGlide();
          flow.fitView({ ...fitOptions, nodes: flow.getNodes().filter((n) => n.type !== "rings") });
        }
        else stepZoom(e.key === "-" ? -1 : 1);
        return;
      }
      if (e.key === "Escape" && focusMode) setFocus(false);
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setFocus(!focusMode);
        return;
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
  }, [edges, cutEdge, focusMode, setFocus, help, linkFrom, flow, stepZoom]);

  const centreInFlow = () => {
    const box = wrapRef.current?.getBoundingClientRect();
    return box ? flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 }) : { x: 0, y: 0 };
  };
  const selectEdge = (edgeId: string) => {
    const c = centreInFlow();
    setCutAt({ edgeId, cx: c.x, cy: c.y });
    setSelected(null);
    setEdges((es) => es.map((e) => (!!e.selected === (e.id === edgeId) ? e : { ...e, selected: e.id === edgeId })));
    setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)));
  };
  const stringsOf = (id: string): DeskString[] =>
    visibleEdges
      .filter((e) => e.source === id || e.target === id)
      .map((e) => ({
        id: e.id,
        other: titleOf(e.source === id ? e.target : e.source),
        label: e.data?.label,
        color: COLOR[e.data?.tone ?? "support"],
        dashed: !!e.data?.dashed,
        cuttable: !!e.data?.cuttable,
      }));

  const actions: DeskActions = {
    rootId: root,
    selectedId: selected,
    mode,
    linkFrom,
    cutAt,
    startLink: (id) => {
      setSelected(null);
      setLinkFrom(id);
    },
    stringsOf,
    selectEdge,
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

  // Any two cards can be linked. A clause and a law become a citation (the page asks for the
  // article); every other pair is the inspector's own string, kept with the board layout.
  const connect = (a: string, b: string) => {
    if (a === b || a === "__rings" || b === "__rings") return;
    if (props.onConnectNodes?.(a, b)) return;
    if (allEdges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))) {
      toast.info("Bu kartalar allaqaçon ulangan");
      return;
    }
    save({ ...stored, noteEdges: [...stored.noteEdges, { id: `ne-${a}-${b}`, source: a, target: b }] });
    toast.success("Kartalar ulandi");
  };
  const onConnect = (c: Connection) => {
    if (c.source && c.target) connect(c.source, c.target);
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
    auto.current = true;
    setStored(EMPTY);
    setFitToken((t) => t + 1);
    toast.success("Iş stoli asl holiga qaytdi");
  };

  const onNodeClick: NodeMouseHandler = (_, n) => {
    if (n.id === "__rings") return;
    if (linkFrom) {
      // second click of "Ulaş": the clicked card is the other end
      const from = linkFrom;
      setLinkFrom(null);
      if (n.id !== from) connect(from, n.id);
      return;
    }
    boardPick.current = n.id;
    setSelected(n.id);
    props.onSelectNode?.(n.id);
  };

  // Wheel zoom of our own: soft (the view eases toward the target over a few frames), about 20% per
  // mouse notch and a few percent per pinch step, around the pointer; quick notches add up. In the
  // page the plain wheel still scrolls the page (a hint says how to zoom); Ctrl/Cmd or a pinch zooms.
  // On the full-size desk the plain wheel zooms.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const step = () => {
      const w = wheel.current;
      if (!w) return;
      const v = flow.getViewport();
      const done = Math.abs(w.target - v.zoom) < 0.0008;
      const z = done ? w.target : v.zoom + (w.target - v.zoom) * 0.24;
      flow.setViewport(zoomAround(v, z, w.px, w.py));
      if (done) wheel.current = null;
      else w.raf = requestAnimationFrame(step);
    };
    const onWheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".react-flow") || t.closest(".nowheel, .react-flow__minimap")) return;
      if (!focusRef.current && !e.ctrlKey && !e.metaKey) {
        setWheelHint(true);
        window.clearTimeout(hintTimer.current);
        hintTimer.current = window.setTimeout(() => setWheelHint(false), 1300);
        return;
      }
      e.preventDefault();
      auto.current = false;
      const pane = (el.querySelector(".react-flow") ?? el).getBoundingClientRect();
      const px = e.clientX - pane.left;
      const py = e.clientY - pane.top;
      const target = Math.min(1.8, Math.max(0.1, (wheel.current?.target ?? flow.getZoom()) * wheelFactor(e)));
      if (wheel.current) Object.assign(wheel.current, { target, px, py });
      else {
        wheel.current = { target, px, py, raf: 0 };
        wheel.current.raf = requestAnimationFrame(step);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (wheel.current) cancelAnimationFrame(wheel.current.raf);
      wheel.current = null;
    };
  }, [flow]);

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
          far && "desk-far",
          linkFrom && "desk-linking",
          focusMode ? "desk-enter fixed inset-0 z-[70] rounded-none" : clsx("relative rounded-[var(--radius-panel)] ring-1 ring-black/10", props.className),
        )}
      >
        <Girih opacity={0.05} />
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStart={() => {
            auto.current = false;
          }}
          onMoveStart={(e) => {
            if (e) auto.current = false;
          }}
          onNodeDoubleClick={(_, n) => {
            if (n.type !== "note" && n.type !== "rings") props.onOpenNode?.(n.id);
          }}
          onNodeDragStop={(_, n) => {
            if (n.id === "__rings") return;
            if (n.type === "note") {
              save({ ...stored, notes: stored.notes.map((x) => (x.id === n.id ? { ...x, x: n.position.x, y: n.position.y } : x)) });
            } else save({ ...stored, positions: { ...stored.positions, [n.id]: n.position } });
          }}
          onNodeClick={onNodeClick}
          onEdgeClick={(e, edge) => {
            // the scissors open next to the point the inspector clicked
            const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
            const c = centreInFlow();
            setCutAt({ edgeId: edge.id, x: p.x, y: p.y, cx: c.x, cy: c.y });
            setSelected(null);
          }}
          onPaneClick={() => {
            setLinkFrom(null);
            setHelp(false);
            setSelected(null);
            props.onSelectNode?.(null);
          }}
          onConnect={onConnect}
          nodeTypes={deskNodeTypes}
          edgeTypes={deskEdgeTypes}
          deleteKeyCode={null}
          zoomOnDoubleClick={false}
          zoomOnScroll={false}
          zoomOnPinch={false}
          preventScrolling={focusMode}
          minZoom={0.1}
          maxZoom={1.8}
          proOptions={{ hideAttribution: true }}
          connectionRadius={40}
          connectionLineStyle={{ stroke: "#ffd86b", strokeWidth: 2.5, strokeDasharray: "6 6" }}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.4} color="rgba(255,255,255,0.10)" />
          <Panel position="top-left" className="pointer-events-none !m-3 flex flex-wrap items-start gap-2" style={{ right: 0 }}>
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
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
              {focusMode && props.title && (
                <span className="max-w-[34vw] truncate rounded-full bg-night/80 px-4 py-2 text-[13.5px] font-semibold text-white ring-1 ring-white/15 backdrop-blur">
                  {props.title}
                </span>
              )}
            </div>
            {/* full size and the legend live apart from the tools, so nothing ever covers them */}
            <div className="pointer-events-auto relative ml-auto flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-full bg-night/80 p-1 ring-1 ring-white/15 backdrop-blur" role="group" aria-label="Körinish">
                {(
                  [
                    ["radial", "Halqa", <Orbit key="o" className="size-3.5" aria-hidden />],
                    ["tree", "Daraxt", <Network key="n" className={clsx("size-3.5", treeDir === "right" && "-rotate-90")} aria-hidden />],
                  ] as const
                ).map(([key, label, icon]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={mode === key}
                    onClick={() => {
                      if (mode === key) return;
                      animate();
                      save({ ...stored, mode: key, positions: {} });
                      setFitToken((t) => t + 1);
                    }}
                    className={clsx(
                      "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold transition-colors",
                      mode === key ? "bg-white text-night" : "text-white/75 hover:text-white",
                    )}
                  >
                    {icon}
                    {label}
                  </button>
                ))}
                {mode === "tree" && (
                  // which way the tree grows; each generation stays on one line either way
                  <button
                    type="button"
                    onClick={() => {
                      animate();
                      save({ ...stored, treeDir: treeDir === "right" ? "down" : "right", positions: {} });
                      setFitToken((t) => t + 1);
                    }}
                    title={treeDir === "right" ? "Daraxtni pastga yoyiş" : "Daraxtni öngga yoyiş"}
                    aria-label={treeDir === "right" ? "Daraxtni pastga yoyiş" : "Daraxtni öngga yoyiş"}
                    className="desk-tree-dir grid size-7 place-items-center rounded-full bg-saffron text-night transition-transform hover:scale-105"
                  >
                    {treeDir === "right" ? <ArrowRight className="size-4" aria-hidden /> : <ArrowDown className="size-4" aria-hidden />}
                  </button>
                )}
              </div>
              <button type="button" onClick={() => setHelp((h) => !h)} aria-expanded={help} className="desk-tool">
                <CircleHelp className="size-4" aria-hidden /> Belgilar
              </button>
              <button
                type="button"
                onClick={() => setFocus(!focusMode)}
                className="desk-tool desk-tool-accent"
                title={focusMode ? "Kiçraytiriş (Esc)" : "Butun ekran (F)"}
              >
                {focusMode ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
                {focusMode ? "Kiçraytiriş" : "Iş stoli"}
              </button>
              {help && <HelpCard />}
            </div>
          </Panel>
          {linkFrom && (
            <Panel position="top-center" className="!mt-[68px] flex items-center gap-3 rounded-full bg-saffron py-1.5 pl-4 pr-1.5 text-[13px] font-semibold text-night shadow-[0_14px_40px_-12px_rgb(0_0_0/0.7)]">
              <Link2 className="size-4 shrink-0" aria-hidden />
              <span className="max-w-[46vw] truncate">«{titleOf(linkFrom)}» kartasidan ip: ikkinçi kartani bosing</span>
              <button type="button" onClick={() => setLinkFrom(null)} className="inline-flex h-7 items-center gap-1 rounded-full bg-night px-3 text-[12px] text-white" title="Esc">
                <X className="size-3.5" aria-hidden /> Bekor
              </button>
            </Panel>
          )}
          <ZoomBar canvas={wrapRef} onFar={setFar} full={focusMode} onFull={() => setFocus(!focusMode)}
            onZoom={stepZoom}
            onFit={() => {
              stopGlide();
              flow.fitView({ ...fitOptions, nodes: cards });
            }}
          />
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            // smaller inside the page, where it would hide cards; full size on the full-screen desk
            style={focusMode ? undefined : { width: 150, height: 100 }}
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
            bgColor="#0e1a3d"
            maskColor="rgba(3,8,22,0.55)"
            maskStrokeColor="#ffd86b"
            maskStrokeWidth={3}
          />
        </ReactFlow>
        <div
          className={clsx(
            "pointer-events-none absolute inset-0 z-[6] grid place-items-center bg-night/30 transition-opacity duration-300",
            wheelHint ? "opacity-100" : "opacity-0",
          )}
          aria-hidden
        >
          <p className="rounded-full bg-night/90 px-4 py-2 text-[13.5px] font-semibold text-white ring-1 ring-white/20">
            Kattalaştiriş: Ctrl + ğildirak, +/− tugmalari yoki «Iş stoli»
          </p>
        </div>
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
