/* Cards for the inspector's desk. Selecting a card shows its toolbar; the dot on the
   right starts a new string; while a string is being drawn the whole card accepts it. */
import { Handle, NodeToolbar, Position, useConnection } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import clsx from "clsx";
import {
  Building2,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Crosshair,
  FileText,
  Library,
  RotateCcw,
  Scale,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { memo, useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import { SEVERITY_LABEL, SEVERITY_TONE } from "../../lib/labels";
import type { Decision, Severity } from "../../lib/types";
import { tilt } from "../board/layout";
import { useDesk } from "./context";

/* ------------------------------------------------------------------ shared */

function Ports({ connectable = true }: { connectable?: boolean }) {
  const inProgress = useConnection((c) => c.inProgress);
  return (
    <>
      {/* the whole card is a drop target only while a string is being drawn */}
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={connectable}
        className="!absolute !inset-0 !h-full !w-full !transform-none !rounded-[inherit] !border-0 !bg-transparent"
        style={{ pointerEvents: inProgress && connectable ? "all" : "none", opacity: 0 }}
      />
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={connectable}
        className={clsx(
          "desk-port !size-3.5 !border-2 !border-white !bg-saffron transition-opacity",
          connectable ? "opacity-0 group-hover:opacity-100" : "!opacity-0",
        )}
      />
    </>
  );
}

function ToolButton({
  onClick,
  icon,
  label,
  tone = "plain",
  disabled,
}: {
  onClick: () => void;
  icon: ReactNode;
  label: string;
  tone?: "plain" | "green" | "red";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "nodrag inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold shadow-[0_8px_20px_-8px_rgb(0_0_0/0.6)] transition-transform hover:-translate-y-px disabled:opacity-50",
        tone === "green" && "bg-verdict-green text-white",
        tone === "red" && "bg-verdict-red text-white",
        tone === "plain" && "bg-white text-ink",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function Toolbar({ id, children }: { id: string; children: ReactNode }) {
  const desk = useDesk();
  const visible = desk.selectedId === id;
  // near an edge of the canvas the toolbar lines up with the card's inner side, so it stays in view
  const [place, setPlace] = useState<{ align: "start" | "center" | "end"; position: Position }>({ align: "center", position: Position.Top });
  useLayoutEffect(() => {
    if (!visible) return;
    const el = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
    const card = el?.getBoundingClientRect();
    const box = el?.closest(".desk-canvas")?.getBoundingClientRect();
    if (!card || !box) return;
    const align = card.left - box.left < 140 ? "start" : box.right - card.right < 140 ? "end" : "center";
    setPlace({ align, position: card.top - box.top < 80 ? Position.Bottom : Position.Top });
  }, [visible, id]);
  return (
    <NodeToolbar isVisible={visible} position={place.position} align={place.align} offset={14} className="flex items-center gap-1.5 rounded-full bg-night/85 p-1 ring-1 ring-white/15 backdrop-blur">
      {children}
    </NodeToolbar>
  );
}

function RootTool({ id }: { id: string }) {
  const desk = useDesk();
  if (desk.rootId === id) return null;
  return <ToolButton onClick={() => desk.makeRoot(id)} icon={<Crosshair className="size-3.5" aria-hidden />} label="Markazga" />;
}

function CollapseBadge({ id }: { id: string }) {
  const desk = useDesk();
  const hidden = desk.hiddenCount[id] ?? 0;
  if (!desk.collapsed.has(id) || !hidden) return null;
  return (
    <button
      type="button"
      onClick={() => desk.toggleCollapse(id)}
      className="nodrag absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-saffron px-2.5 py-0.5 text-[11.5px] font-bold text-night shadow"
    >
      +{hidden}
    </button>
  );
}

/* ------------------------------------------------------------------ root: document */

export type DeskDocData = { company: string; title: string; subtitle?: string; unfair: number; confirmed: number; rejected: number };

export const DeskDoc = memo(function DeskDoc({ id, data, selected }: NodeProps<Node<DeskDocData, "doc">>) {
  const desk = useDesk();
  const isRoot = desk.rootId === id;
  return (
    <div className={clsx("group relative w-[250px]", isRoot && "desk-root")}>
      <Toolbar id={id}>
        <RootTool id={id} />
        {desk.openNode && <ToolButton onClick={() => desk.openNode!(id)} icon={<FileText className="size-3.5" aria-hidden />} label="Oçiş" />}
      </Toolbar>
      <div
        className={clsx(
          "card-pin relative rounded-[14px] bg-sheet p-4 text-ink",
          selected ? "shadow-[0_0_0_3px_rgb(255_216_107/0.95),0_24px_60px_-18px_rgb(0_0_0/0.75)]" : "shadow-[0_24px_60px_-20px_rgb(0_0_0/0.7)]",
        )}
      >
        <Ports connectable={false} />
        <div className="desk-far-face gap-2 bg-sheet px-5" aria-hidden>
          <span className="line-clamp-2 text-[28px] font-bold leading-[1.1]">{data.company}</span>
          <span className="flex gap-2 text-[19px] font-bold">
            <span className="text-carmine">{data.unfair} band</span>
            <span className="text-verdict-green">{data.confirmed} ✓</span>
            <span className="text-verdict-red">{data.rejected} ✗</span>
          </span>
        </div>
        <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-faint">
          <FileText className="size-3.5" aria-hidden /> {data.subtitle ?? "Hujjat"}
        </p>
        <p className="mt-1 text-[15px] font-semibold leading-snug">{data.company}</p>
        <p className="text-[12.5px] leading-snug text-ink-soft">{data.title}</p>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px] font-semibold">
          <span className="rounded-full bg-carmine-50 px-2 py-0.5 text-carmine">{data.unfair} band</span>
          <span className="rounded-full bg-verdict-green-50 px-2 py-0.5 text-verdict-green">{data.confirmed} tasdiq</span>
          <span className="rounded-full bg-verdict-red-50 px-2 py-0.5 text-verdict-red">{data.rejected} rad</span>
        </div>
      </div>
      <CollapseBadge id={id} />
    </div>
  );
});

/* ------------------------------------------------------------------ root: company */

export type DeskCompanyData = { name: string; documents: number; unfair: number };

export const DeskCompany = memo(function DeskCompany({ id, data, selected }: NodeProps<Node<DeskCompanyData, "company">>) {
  return (
    <div className="group relative">
      <Toolbar id={id}>
        <RootTool id={id} />
      </Toolbar>
      <div
        className={clsx(
          "grad-tile grid size-[200px] place-items-center rounded-full p-5 text-center text-white ring-8 ring-white/10",
          selected ? "shadow-[0_0_0_4px_rgb(255_216_107/0.9),0_0_90px_14px_rgb(42_82_176/0.6)]" : "shadow-[0_0_90px_10px_rgb(42_82_176/0.55)]",
        )}
      >
        <Ports connectable={false} />
        <div className="desk-far-face grad-tile items-center gap-1 px-4 text-center" aria-hidden>
          <span className="line-clamp-3 text-[27px] font-bold leading-[1.1]">{data.name}</span>
          <span className="text-[19px] font-semibold text-white/80">{data.unfair} band</span>
        </div>
        <div>
          <Building2 className="mx-auto size-6 text-saffron" aria-hidden />
          <p className="mt-1.5 text-[16px] font-semibold leading-tight">{data.name}</p>
          <p className="mt-1 text-[12px] text-white/75">{data.documents} hujjat</p>
          <p className="text-[12px] text-white/75">{data.unfair} adolatsiz band</p>
        </div>
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------ law (legal source) */

export type DeskLawData = { title: string; subtitle?: string; count: number; clean?: boolean; articles?: string };

export const DeskLaw = memo(function DeskLaw({ id, data, selected }: NodeProps<Node<DeskLawData, "law">>) {
  const desk = useDesk();
  const collapsed = desk.collapsed.has(id);
  return (
    <div className="group relative w-[240px]">
      <Toolbar id={id}>
        <RootTool id={id} />
        {data.count > 0 && (
          <ToolButton
            onClick={() => desk.toggleCollapse(id)}
            icon={collapsed ? <ChevronsUpDown className="size-3.5" aria-hidden /> : <ChevronsDownUp className="size-3.5" aria-hidden />}
            label={collapsed ? "Yoyiş" : "Yiğiş"}
          />
        )}
        {desk.openNode && <ToolButton onClick={() => desk.openNode!(id)} icon={<Library className="size-3.5" aria-hidden />} label="Moddalar" />}
      </Toolbar>
      <div
        className={clsx(
          "card-pin relative min-h-[92px] rounded-[12px] p-3.5 ring-1 transition-[box-shadow,opacity] duration-300",
          data.clean ? "bg-white/[0.07] text-white/70 ring-white/15" : "bg-[#13245a] text-white ring-[#ff6b5e]/40",
          selected
            ? "shadow-[0_0_0_3px_rgb(255_216_107/0.9),0_24px_50px_-18px_rgb(0_0_0/0.7)]"
            : data.clean
              ? ""
              : "shadow-[0_0_44px_-8px_rgb(255_107_94/0.5)]",
        )}
        style={{ transform: `rotate(${tilt(id)}deg)` }}
      >
        <Ports />
        <div className={clsx("desk-far-face gap-1.5 px-4", data.clean ? "bg-[#17213f]" : "bg-[#13245a]")} aria-hidden>
          <span className="line-clamp-2 text-[21px] font-bold leading-[1.12]">{data.title}</span>
          <span className={clsx("text-[19px] font-semibold", data.count ? "text-[#ffb3ac]" : "text-white/55")}>{data.count ? `${data.count} band` : "toza"}</span>
        </div>
        <div className="flex items-center gap-2 text-[11.5px] text-white/60">
          <Scale className="size-3.5 text-saffron" aria-hidden /> Qonun
          <span className={clsx("ml-auto rounded-full px-2 font-semibold", data.count ? "bg-[#ff6b5e]/20 text-[#ffb3ac]" : "bg-white/10 text-white/60")}>
            {data.count ? `${data.count} band` : "toza"}
          </span>
        </div>
        <p className="mt-1.5 text-[13.5px] font-semibold leading-snug">{data.title}</p>
        {data.articles && <p className="mt-1 text-[11.5px] text-white/60">{data.articles}</p>}
      </div>
      <CollapseBadge id={id} />
    </div>
  );
});

/* ------------------------------------------------------------------ clause */

export type DeskClauseData = {
  number: string | null;
  excerpt: string;
  severity: Severity | null;
  category: string;
  decision: Decision;
  dim?: boolean;
};

export const DeskClause = memo(function DeskClause({ id, data, selected }: NodeProps<Node<DeskClauseData, "clause">>) {
  const desk = useDesk();
  const tone = data.severity ? SEVERITY_TONE[data.severity] : null;
  const busy = desk.busy.has(id);
  const verdict =
    data.decision === "confirmed"
      ? "border-verdict-green bg-verdict-green-50"
      : data.decision === "rejected"
        ? "border-verdict-red bg-verdict-red-50"
        : "border-transparent bg-[#fffdf6]";
  return (
    <div className="group relative w-[260px]">
      <Toolbar id={id}>
        {data.decision !== "confirmed" && desk.decide && (
          <ToolButton tone="green" disabled={busy} onClick={() => desk.decide!(id, "confirmed")} icon={<Check className="size-3.5" aria-hidden />} label="Tasdiqlaş" />
        )}
        {data.decision !== "rejected" && desk.decide && (
          <ToolButton tone="red" disabled={busy} onClick={() => desk.decide!(id, "rejected")} icon={<X className="size-3.5" aria-hidden />} label="Rad etiş" />
        )}
        {data.decision !== "pending" && desk.decide && (
          <ToolButton disabled={busy} onClick={() => desk.decide!(id, "pending")} icon={<RotateCcw className="size-3.5" aria-hidden />} label="Bekor qiliş" />
        )}
        <RootTool id={id} />
        {desk.openNode && <ToolButton onClick={() => desk.openNode!(id)} icon={<FileText className="size-3.5" aria-hidden />} label="Matn" />}
      </Toolbar>
      <div
        className={clsx(
          "card-pin relative overflow-hidden rounded-[12px] border-2 text-ink transition-[box-shadow,background,border-color,opacity] duration-300",
          verdict,
          selected ? "shadow-[0_0_0_3px_rgb(255_216_107/0.9),0_24px_50px_-18px_rgb(0_0_0/0.7)]" : "shadow-[0_18px_40px_-18px_rgb(0_0_0/0.65)]",
          busy && "animate-pulse",
        )}
        style={{ transform: `rotate(${tilt(id)}deg)` }}
      >
        <Ports />
        <div
          className={clsx(
            "desk-far-face left-1.5 gap-1 pl-4 pr-3",
            data.decision === "confirmed" ? "bg-verdict-green-50" : data.decision === "rejected" ? "bg-verdict-red-50" : "bg-[#fffdf6]",
          )}
          aria-hidden
        >
          <span
            className={clsx(
              "flex items-baseline justify-between text-[40px] font-bold leading-none",
              data.decision === "confirmed" ? "text-verdict-green" : data.decision === "rejected" ? "text-verdict-red" : (tone?.text ?? "text-ink"),
            )}
          >
            {data.number ?? "Band"}
            {data.decision === "confirmed" && <Check className="size-9" strokeWidth={3} />}
            {data.decision === "rejected" && <X className="size-9" strokeWidth={3} />}
          </span>
          <span className="line-clamp-2 text-[21px] font-semibold leading-[1.12]">{data.category}</span>
        </div>
        <span
          className={clsx(
            "absolute inset-y-0 left-0 w-1.5",
            data.decision === "confirmed" ? "bg-verdict-green" : data.decision === "rejected" ? "bg-verdict-red" : (tone?.bar ?? "bg-rule-strong"),
          )}
          aria-hidden
        />
        <div className="p-3 pl-4">
          <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold">
            <span className="text-ink-faint">{data.number ? `${data.number}-band` : "Band"}</span>
            {data.decision === "pending" && data.severity && <span className={tone?.text}>{SEVERITY_LABEL[data.severity]}</span>}
            {data.decision === "confirmed" && <span className="text-verdict-green">Tasdiqlandi</span>}
            {data.decision === "rejected" && <span className="text-verdict-red">Rad etildi</span>}
          </div>
          <p className="mt-1 text-[13px] font-semibold leading-snug">{data.category}</p>
          <p className="mt-1 line-clamp-3 font-serif text-[12px] leading-snug text-ink-soft">«{data.excerpt}»</p>
        </div>
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------ inspector note */

export type DeskNoteData = { text: string };

export const DeskNote = memo(function DeskNote({ id, data, selected }: NodeProps<Node<DeskNoteData, "note">>) {
  const desk = useDesk();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(data.text);
  return (
    <div className="group relative w-[210px]">
      <Toolbar id={id}>
        <ToolButton onClick={() => setEditing(true)} icon={<StickyNote className="size-3.5" aria-hidden />} label="Tahrirlaş" />
        <ToolButton tone="red" onClick={() => desk.removeNote(id)} icon={<Trash2 className="size-3.5" aria-hidden />} label="Öçiriş" />
      </Toolbar>
      <div
        className={clsx(
          "relative min-h-[96px] rounded-[4px] bg-[#ffe58f] p-3 pt-4 text-[13px] leading-snug text-[#3a2f0b]",
          selected ? "shadow-[0_0_0_3px_rgb(255_255_255/0.9),0_20px_40px_-16px_rgb(0_0_0/0.7)]" : "shadow-[0_20px_40px_-18px_rgb(0_0_0/0.7)]",
        )}
        style={{ transform: `rotate(${tilt(id) * 2}deg)` }}
        onDoubleClick={() => setEditing(true)}
      >
        <span className="absolute -top-2 left-1/2 h-4 w-14 -translate-x-1/2 rotate-[-3deg] bg-white/50" aria-hidden />
        <Ports />
        {!editing && (
          <div className="desk-far-face bg-[#ffe58f] px-3" aria-hidden>
            <span className="line-clamp-3 text-[22px] font-semibold leading-[1.12]">{data.text}</span>
          </div>
        )}
        {editing ? (
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              setEditing(false);
              desk.updateNote(id, text.trim() || "Izoh");
            }}
            className="nodrag nowheel h-24 w-full resize-none bg-transparent font-medium outline-none"
          />
        ) : (
          <p className="whitespace-pre-line font-medium">{data.text}</p>
        )}
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------ orbit rings (background) */

export type DeskRingsData = { radii: number[]; labels: string[] };

export const DeskRings = memo(function DeskRings({ data }: NodeProps<Node<DeskRingsData, "rings">>) {
  if (!data.radii.length) return null;
  const max = Math.max(...data.radii) + 60;
  return (
    <svg width={max * 2} height={max * 2} className="pointer-events-none overflow-visible" aria-hidden>
      <defs>
        <radialGradient id="desk-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2a52b0" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#2a52b0" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={max} cy={max} r={data.radii[0] * 0.8} fill="url(#desk-core)" />
      {data.radii.map((r, i) => (
        <g key={r}>
          <circle cx={max} cy={max} r={r} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="2" strokeDasharray={i % 2 ? "2 12" : "10 12"} />
          <text x={max + 14} y={max - r - 14} fill="rgba(255,255,255,0.55)" fontSize="26" fontWeight="600" fontFamily="var(--font-sans)">
            {data.labels[i]}
          </text>
        </g>
      ))}
    </svg>
  );
});

export const deskNodeTypes = {
  doc: DeskDoc,
  company: DeskCompany,
  law: DeskLaw,
  clause: DeskClause,
  note: DeskNote,
  rings: DeskRings,
};

/** Approximate card sizes, to centre cards on their layout point before they are measured. */
export const NODE_SIZE: Record<string, { w: number; h: number }> = {
  doc: { w: 250, h: 120 },
  company: { w: 200, h: 200 },
  law: { w: 240, h: 96 },
  clause: { w: 260, h: 118 },
  note: { w: 210, h: 96 },
};
