/* The investigation boards (documents map, collections, editions): drag cards, zoom softly with the
   wheel, and open the board full size from the corner icon of the zoom bar, like the desk. */
import "@xyflow/react/dist/style.css";
import { Background, BackgroundVariant, MiniMap, ReactFlow, ReactFlowProvider, useNodesInitialized, useNodesState, useReactFlow } from "@xyflow/react";
import type { Edge, Node, NodeMouseHandler } from "@xyflow/react";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { WheelHint, ZoomBar, useFullSize, useSoftWheel, useZoomSteps } from "../flow/camera";
import { CanvasBackdrop } from "../flow/CanvasBackdrop";
import type { CanvasTone } from "../flow/CanvasBackdrop";
import { edgeTypes } from "./edges";
import { nodeTypes } from "./nodes";

const FIT = { padding: "10%", maxZoom: 1.05 } as const;

/** Fit the whole board whenever its set of nodes changes (data often arrives after the first render). */
function AutoFit({ signature, stopGlide }: { signature: string; stopGlide: () => void }) {
  const flow = useReactFlow();
  const ready = useNodesInitialized();
  useEffect(() => {
    if (!ready) return;
    // wait a frame or two: nodes added in this render are measured after it
    const t = setTimeout(() => {
      stopGlide();
      flow.fitView({ ...FIT, duration: 250 });
    }, 90);
    return () => clearTimeout(t);
  }, [ready, signature, flow, stopGlide]);
  return null;
}

function FocusOn({ nodeId }: { nodeId?: string | null }) {
  const flow = useReactFlow();
  useEffect(() => {
    if (!nodeId) return;
    const n = flow.getNode(nodeId);
    if (!n) return;
    const w = n.measured?.width ?? 260;
    const h = n.measured?.height ?? 120;
    flow.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: Math.max(flow.getZoom(), 0.75), duration: 600 });
  }, [nodeId, flow]);
  return null;
}

/** Keeps dragged positions while the input graph stays the same; new data resets the layout. */
function useDraggable(input: Node[]) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(input);
  useEffect(() => setNodes(input), [input, setNodes]);
  return { nodes, onNodesChange };
}

interface BoardProps {
  nodes: Node[];
  edges: Edge[];
  onNodeClick?: NodeMouseHandler;
  focusId?: string | null;
  className?: string;
  children?: ReactNode;
  minimap?: boolean;
  /** colours of the sky behind the graph */
  tone?: CanvasTone;
}

export function Board(props: BoardProps) {
  return (
    <ReactFlowProvider>
      <BoardFlow {...props} />
    </ReactFlowProvider>
  );
}

function BoardFlow({ nodes: input, edges, onNodeClick, focusId, className, children, minimap = true, tone = "teal" }: BoardProps) {
  const { nodes, onNodesChange } = useDraggable(input);
  const flow = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const [refit, setRefit] = useState(0);
  const { full, fullRef, setFull } = useFullSize({ keys: true, onChange: () => setRefit((r) => r + 1) });
  const { stopGlide, hint } = useSoftWheel(wrap, { free: () => fullRef.current, min: 0.2, max: 1.8 });
  const stepZoom = useZoomSteps(stopGlide, 0.2, 1.8);
  const fitAll = () => {
    stopGlide();
    flow.fitView({ ...FIT, duration: 300 });
  };
  // entering or leaving full size changes the canvas: show the whole board again
  useEffect(() => {
    if (!refit) return;
    const t = setTimeout(() => {
      stopGlide();
      flow.fitView({ ...FIT, duration: 300 });
    }, 160);
    return () => clearTimeout(t);
  }, [refit, flow, stopGlide]);
  return (
    <div
      ref={wrap}
      className={clsx(
        "board overflow-hidden",
        full ? "desk-enter fixed inset-0 z-[70] rounded-none" : clsx("relative rounded-[var(--radius-panel)] ring-1 ring-black/10", className),
      )}
    >
      <CanvasBackdrop tone={tone} />
      <ReactFlow
        nodes={nodes}
        onNodesChange={onNodesChange}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        fitView
        fitViewOptions={FIT}
        minZoom={0.2}
        maxZoom={1.8}
        nodesConnectable={false}
        elementsSelectable
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={full}
        proOptions={{ hideAttribution: true }}
      >
        <Background id="fine" variant={BackgroundVariant.Dots} gap={22} size={1.3} color="rgba(255,255,255,0.12)" />
        <Background id="marks" variant={BackgroundVariant.Cross} gap={132} size={9} lineWidth={1} color="rgba(255,216,107,0.2)" />
        <ZoomBar canvas={wrap} full={full} onFull={() => setFull(!full)} onZoom={stepZoom} onFit={fitAll} />
        {minimap && (
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            style={full ? undefined : { width: 150, height: 100 }}
            nodeColor={(n) => (n.type === "law" ? "#2a52b0" : n.type === "clause" ? "#ff6b5e" : n.type === "hub" ? "#22b8ad" : "#e8eefa")}
            bgColor="#0e1a3d"
            maskColor="rgba(3,8,22,0.55)"
            maskStrokeColor="#ffd86b"
            maskStrokeWidth={3}
          />
        )}
        <AutoFit signature={nodes.map((n) => n.id).join("|")} stopGlide={stopGlide} />
        <FocusOn nodeId={focusId} />
      </ReactFlow>
      <WheelHint show={hint} />
      {children}
    </div>
  );
}
