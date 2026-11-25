import { createContext, useContext } from "react";
import type { Decision } from "../../lib/types";

/** Actions the desk offers to its nodes and edges (toolbars, cut buttons, notes). */
export interface DeskActions {
  rootId: string;
  selectedId: string | null;
  collapsed: Set<string>;
  hiddenCount: Record<string, number>;
  busy: Set<string>;
  decide?: (nodeId: string, decision: Decision) => void;
  openNode?: (nodeId: string) => void;
  makeRoot: (nodeId: string) => void;
  toggleCollapse: (nodeId: string) => void;
  cutEdge: (edgeId: string) => void;
  updateNote: (nodeId: string, text: string) => void;
  removeNote: (nodeId: string) => void;
}

export const DeskContext = createContext<DeskActions | null>(null);

export function useDesk(): DeskActions {
  const ctx = useContext(DeskContext);
  if (!ctx) throw new Error("useDesk outside Desk");
  return ctx;
}
