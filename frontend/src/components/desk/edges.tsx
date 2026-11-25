/* Desk strings: centre to centre with a slight sag. A selected cuttable string shows scissors. */
import { BaseEdge, EdgeLabelRenderer, useInternalNode } from "@xyflow/react";
import type { Edge, EdgeProps } from "@xyflow/react";
import clsx from "clsx";
import { Scissors } from "lucide-react";
import { memo } from "react";
import { useDesk } from "./context";

export type DeskTone = "support" | "high" | "medium" | "low" | "confirmed" | "rejected" | "note";

export const COLOR: Record<DeskTone, string> = {
  support: "rgba(255,255,255,0.32)",
  high: "#ff6b5e",
  medium: "#f5a623",
  low: "#7da2f0",
  confirmed: "#22c55e",
  rejected: "#ef4444",
  note: "#ffd86b",
};

export type DeskEdgeData = {
  tone: DeskTone;
  label?: string;
  cuttable?: boolean;
  dashed?: boolean;
  active?: boolean;
  dim?: boolean;
  /** a clause's second or later law: drawn quietly until its clause or law is in focus */
  faint?: boolean;
  /** "elbow": a tree branch from the parent's bottom to the child's top; otherwise a sagging string */
  shape?: "curve" | "elbow";
};

export const DeskEdge = memo(function DeskEdge({ id, source, target, data, selected }: EdgeProps<Edge<DeskEdgeData, "desk">>) {
  const desk = useDesk();
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  if (!s || !t) return null;
  const sh = s.measured.height ?? 0;
  const th = t.measured.height ?? 0;
  const sx = s.internals.positionAbsolute.x + (s.measured.width ?? 0) / 2;
  const sy = s.internals.positionAbsolute.y + sh / 2;
  const tx = t.internals.positionAbsolute.x + (t.measured.width ?? 0) / 2;
  const ty = t.internals.positionAbsolute.y + th / 2;
  let path: string;
  let lx: number;
  let ly: number;
  if (data?.shape === "elbow" && Math.abs(ty - sy) > (sh + th) / 2 + 24) {
    // tree branch: down from the upper card, along a shared bus line, down into the lower card
    const [a, b] = sy < ty ? [{ x: sx, y: sy, h: sh }, { x: tx, y: ty, h: th }] : [{ x: tx, y: ty, h: th }, { x: sx, y: sy, h: sh }];
    const y1 = a.y + a.h / 2;
    const y2 = b.y - b.h / 2;
    const ym = y1 + Math.min(44, (y2 - y1) / 2);
    const dx = b.x - a.x;
    const r = Math.min(14, Math.abs(dx) / 2, (ym - y1) / 2, (y2 - ym) / 2);
    const k = Math.sign(dx);
    path =
      Math.abs(dx) < 1
        ? `M${a.x} ${y1} V ${y2}`
        : `M${a.x} ${y1} V ${ym - r} Q ${a.x} ${ym} ${a.x + k * r} ${ym} H ${b.x - k * r} Q ${b.x} ${ym} ${b.x} ${ym + r} V ${y2}`;
    lx = b.x;
    ly = (ym + y2) / 2;
  } else {
    const len = Math.hypot(tx - sx, ty - sy);
    const mx = (sx + tx) / 2;
    const my = (sy + ty) / 2 + Math.min(46, len * 0.09);
    path = `M${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`;
    // label sits on the curve's midpoint
    lx = 0.25 * sx + 0.5 * mx + 0.25 * tx;
    ly = 0.25 * sy + 0.5 * my + 0.25 * ty;
  }
  const tone = data?.tone ?? "support";
  const strong = tone !== "support";
  const active = selected || data?.active;
  const color = COLOR[tone];
  return (
    <>
      {strong && (
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeOpacity={data?.dim ? 0.05 : active ? 0.5 : 0.2}
          strokeWidth={active ? 12 : 8}
          className="desk-string-glow"
          style={{ filter: "blur(4px)" }}
        />
      )}
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={26}
        className={clsx("desk-string", active && strong && !data?.dashed && "string-flow")}
        style={{
          stroke: color,
          strokeWidth: strong ? (active ? 3.2 : 2.2) : 1.4,
          strokeDasharray: data?.dashed ? "7 7" : undefined,
          opacity: data?.dim ? 0.18 : data?.faint && !active ? 0.38 : 1,
          transition: "opacity .3s, stroke .3s",
        }}
      />
      {(data?.label || (selected && data?.cuttable)) && (
        <EdgeLabelRenderer>
          <div
            className="desk-edge-label nodrag nopan absolute items-center gap-1"
            data-active={active ? "true" : undefined}
            style={{
              // a string in focus keeps its label and scissors readable at any zoom
              transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)${active ? " scale(calc(1 / min(var(--desk-zoom, 1), 1)))" : ""}`,
              pointerEvents: "all",
              opacity: data?.dim ? 0.25 : data?.faint && !active ? 0.5 : 1,
              zIndex: active ? 10 : undefined,
            }}
          >
            {data?.label && (
              <span
                onClick={() => desk.selectEdge(id)}
                title="Ipni tanlaş"
                className={clsx(
                  "cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-[0_6px_16px_-6px_rgb(0_0_0/0.6)]",
                  active ? "bg-saffron text-night" : "bg-night/90 text-white/85 ring-1 ring-white/15",
                )}
              >
                {data.label}
              </span>
            )}
            {selected && data?.cuttable && (
              <button
                type="button"
                onClick={() => desk.cutEdge(id)}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-verdict-red px-2.5 text-[11.5px] font-semibold text-white shadow-[0_8px_20px_-8px_rgb(0_0_0/0.7)] hover:brightness-110"
              >
                <Scissors className="size-3.5" aria-hidden /> Uziş
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const deskEdgeTypes = { desk: DeskEdge };
