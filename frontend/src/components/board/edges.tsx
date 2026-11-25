/* Board edges: red strings for violations, thin lines for support links. */
import { BaseEdge, EdgeLabelRenderer, getBezierPath, useInternalNode } from "@xyflow/react";
import type { Edge, EdgeProps } from "@xyflow/react";
import clsx from "clsx";
import { memo } from "react";

export type StringTone = "high" | "medium" | "low" | "support" | "turquoise" | "violation";

const COLOR: Record<StringTone, string> = {
  high: "#ff6b5e",
  medium: "#f5a623",
  low: "#7da2f0",
  violation: "#ff6b5e",
  support: "rgba(255,255,255,0.35)",
  turquoise: "#22b8ad",
};

export type StringEdgeData = { tone: StringTone; label?: string; active?: boolean };

export const StringEdge = memo(function StringEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<Edge<StringEdgeData, "string">>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.35 });
  const tone = data?.tone ?? "support";
  const strong = tone !== "support";
  const active = selected || data?.active;
  return (
    <>
      {strong && (
        <path d={path} fill="none" stroke={COLOR[tone]} strokeOpacity={active ? 0.45 : 0.18} strokeWidth={active ? 10 : 7} style={{ filter: "blur(3px)" }} />
      )}
      <BaseEdge
        id={id}
        path={path}
        className={clsx(active && strong && "string-flow")}
        style={{ stroke: COLOR[tone], strokeWidth: strong ? (active ? 3 : 2.2) : 1.3 }}
      />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className={clsx(
              "nodrag nopan pointer-events-none absolute rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-[0_6px_16px_-6px_rgb(0_0_0/0.6)]",
              active ? "bg-saffron text-night" : "bg-night/90 text-white/85 ring-1 ring-white/15",
            )}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

/** Centre-to-centre string for radial layouts: no loops around fixed handles. */
export const FloatingEdge = memo(function FloatingEdge({ id, source, target, data, selected }: EdgeProps<Edge<StringEdgeData, "floating">>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  if (!s || !t) return null;
  const sx = s.internals.positionAbsolute.x + (s.measured.width ?? 0) / 2;
  const sy = s.internals.positionAbsolute.y + (s.measured.height ?? 0) / 2;
  const tx = t.internals.positionAbsolute.x + (t.measured.width ?? 0) / 2;
  const ty = t.internals.positionAbsolute.y + (t.measured.height ?? 0) / 2;
  // a slight sag, like a string pinned at both ends
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2 + Math.min(40, Math.hypot(tx - sx, ty - sy) * 0.08);
  const path = `M${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`;
  const tone = data?.tone ?? "support";
  const strong = tone !== "support";
  const active = selected || data?.active;
  return (
    <>
      {strong && <path d={path} fill="none" stroke={COLOR[tone]} strokeOpacity={active ? 0.45 : 0.16} strokeWidth={8} style={{ filter: "blur(3px)" }} />}
      <BaseEdge id={id} path={path} className={clsx(active && strong && "string-flow")} style={{ stroke: COLOR[tone], strokeWidth: strong ? 2 : 1.3 }} />
    </>
  );
});

export const edgeTypes = { string: StringEdge, floating: FloatingEdge };
