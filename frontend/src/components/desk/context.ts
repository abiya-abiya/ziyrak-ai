import { createContext, useContext } from "react";
import type { Decision } from "../../lib/types";

/** One string at a card, as its toolbar lists it. */
export interface DeskString {
  id: string;
  /** the card at the other end */
  other: string;
  label?: string;
  color: string;
  dashed: boolean;
  cuttable: boolean;
}

/** Actions the desk offers to its nodes and edges (toolbars, cut buttons, notes). */
export interface DeskActions {
  rootId: string;
  selectedId: string | null;
  mode: "radial" | "tree";
  /** card a new string starts from while the inspector picks its other end */
  linkFrom: string | null;
  collapsed: Set<string>;
  hiddenCount: Record<string, number>;
  busy: Set<string>;
  decide?: (nodeId: string, decision: Decision) => void;
  openNode?: (nodeId: string) => void;
  makeRoot: (nodeId: string) => void;
  startLink: (nodeId: string) => void;
  stringsOf: (nodeId: string) => DeskString[];
  selectEdge: (edgeId: string) => void;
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
