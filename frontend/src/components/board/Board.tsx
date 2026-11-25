import "@xyflow/react/dist/style.css";
import { Background, BackgroundVariant, Controls, MiniMap, ReactFlow, ReactFlowProvider, useNodesInitialized, useNodesState, useReactFlow } from "@xyflow/react";
import type { Edge, Node, NodeMouseHandler } from "@xyflow/react";
import clsx from "clsx";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { edgeTypes } from "./edges";
import { nodeTypes } from "./nodes";

/** Fit the whole board whenever its set of nodes changes (data often arrives after the first render). */
function AutoFit({ signature }: { signature: string }) {
  const flow = useReactFlow();
  const ready = useNodesInitialized();
  useEffect(() => {
    if (!ready) return;
    // wait a frame or two: nodes added in this render are measured after it
    const t = setTimeout(() => flow.fitView({ padding: "10%", maxZoom: 1.05, duration: 250 }), 90);
    return () => clearTimeout(t);
  }, [ready, signature, flow]);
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

export function Board({
  nodes,
  edges,
  onNodeClick,
  focusId,
  className,
  children,
  minimap = true,
}: {
  nodes: Node[];
  edges: Edge[];
  onNodeClick?: NodeMouseHandler;
  focusId?: string | null;
  className?: string;
  children?: ReactNode;
  minimap?: boolean;
}) {
  return (
    <div className={clsx("board relative overflow-hidden rounded-[var(--radius-panel)] ring-1 ring-black/10", className)}>
      <ReactFlowProvider>
        <BoardFlow nodes={nodes} edges={edges} onNodeClick={onNodeClick} focusId={focusId} minimap={minimap} />
      </ReactFlowProvider>
      {children}
    </div>
  );
}

function BoardFlow({
  nodes: input,
  edges,
  onNodeClick,
  focusId,
  minimap,
}: {
  nodes: Node[];
  edges: Edge[];
  onNodeClick?: NodeMouseHandler;
  focusId?: string | null;
  minimap: boolean;
}) {
  const { nodes, onNodesChange } = useDraggable(input);
  return (
        <ReactFlow
          nodes={nodes}
          onNodesChange={onNodesChange}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodeClick={onNodeClick}
          fitView
          fitViewOptions={{ padding: "10%", maxZoom: 1.05 }}
          minZoom={0.2}
          maxZoom={1.8}
          nodesConnectable={false}
          elementsSelectable
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} color="rgba(255,255,255,0.14)" />
          <Controls showInteractive={false} position="bottom-left" />
          {minimap && (
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              nodeColor={(n) => (n.type === "law" ? "#2a52b0" : n.type === "clause" ? "#ff6b5e" : n.type === "hub" ? "#22b8ad" : "#e8eefa")}
              maskColor="rgba(10,20,48,0.6)"
            />
          )}
          <AutoFit signature={nodes.map((n) => n.id).join("|")} />
          <FocusOn nodeId={focusId} />
        </ReactFlow>
  );
}
