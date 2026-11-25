/* Night header band for app pages, in the landing hero's family: an aurora over a grid floor, and
   the page's subject as a small 3D object (papers, a network of laws, a lens, a timeline, a seal, a
   chart, company towers), with a drawn motif as its stand-in. */
import clsx from "clsx";
import { Suspense, lazy, useState } from "react";
import type { ReactNode } from "react";
import { Grain, NightFloor } from "./bg/Backdrop";
import type { SceneKind } from "./bg/Scene3D";
import { useIdle } from "./bg/useLater";
import { Aurora } from "./fx";

export type Motif = "papers" | "constellation" | "lens" | "timeline" | "seal" | "chart";

const STROKE = "rgb(255 255 255 / 0.22)";
const ACCENT = "rgb(255 216 107 / 0.75)";
const TEAL = "rgb(34 184 173 / 0.7)";

function Papers() {
  return (
    <g fill="none" stroke={STROKE} strokeWidth="1.2">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${70 + i * 34} ${30 + i * 14}) rotate(${-8 + i * 7})`}>
          <rect width="150" height="190" rx="8" fill="rgb(255 255 255 / 0.03)" />
          {Array.from({ length: 9 }, (_, k) => (
            <line key={k} x1="18" x2={k % 3 === 2 ? 96 : 132} y1={34 + k * 16} y2={34 + k * 16} />
          ))}
          {i === 2 && <rect x="16" y="80" width="104" height="12" rx="3" fill={ACCENT} stroke="none" opacity="0.55" />}
        </g>
      ))}
    </g>
  );
}

const STARS: [number, number][] = [
  [60, 60], [140, 30], [210, 90], [120, 140], [260, 40], [300, 130], [190, 200], [80, 210], [340, 70], [250, 230],
];
const LINKS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [1, 4], [4, 5], [2, 5], [3, 6], [6, 7], [5, 8], [6, 9], [5, 9]];

function Constellation() {
  return (
    <g>
      {LINKS.map(([a, b], i) => (
        <line key={i} x1={STARS[a][0]} y1={STARS[a][1]} x2={STARS[b][0]} y2={STARS[b][1]} stroke={i === 4 || i === 5 ? ACCENT : STROKE} strokeWidth="1.2" />
      ))}
      {STARS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === 2 ? 9 : i % 3 === 0 ? 6 : 4} fill={i === 2 ? TEAL : "rgb(255 255 255 / 0.7)"} className={i % 2 ? "hero-pulse" : undefined} />
      ))}
    </g>
  );
}

function Lens() {
  return (
    <g fill="none" stroke={STROKE} strokeWidth="1.2">
      {Array.from({ length: 8 }, (_, i) => (
        <line key={`v${i}`} x1={40 + i * 40} y1="0" x2={40 + i * 40} y2="260" strokeOpacity="0.4" />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <line key={`h${i}`} x1="0" y1={20 + i * 44} x2="360" y2={20 + i * 44} strokeOpacity="0.4" />
      ))}
      <g className="hero-spin" style={{ transformOrigin: "200px 120px" }}>
        <circle cx="200" cy="120" r="92" strokeDasharray="4 10" />
      </g>
      <circle cx="200" cy="120" r="64" stroke={TEAL} strokeWidth="2" />
      <circle cx="200" cy="120" r="28" />
      <line x1="246" y1="166" x2="320" y2="240" stroke={TEAL} strokeWidth="8" strokeLinecap="round" />
      <rect x="150" y="112" width="100" height="10" rx="3" fill={ACCENT} stroke="none" opacity="0.6" />
    </g>
  );
}

function Timeline() {
  const pts = [30, 110, 190, 270, 340];
  return (
    <g>
      <line x1="10" y1="130" x2="360" y2="130" stroke={STROKE} strokeWidth="1.5" />
      {Array.from({ length: 36 }, (_, i) => (
        <line key={i} x1={10 + i * 10} x2={10 + i * 10} y1={i % 5 === 0 ? 118 : 124} y2="130" stroke={STROKE} />
      ))}
      {pts.map((x, i) => (
        <g key={x}>
          <circle cx={x} cy="130" r={i === 3 ? 9 : 6} fill={i === 3 ? "rgb(255 107 94 / 0.85)" : i === 2 ? TEAL : "rgb(255 255 255 / 0.65)"} className={i === 3 ? "hero-pulse" : undefined} />
          <rect x={x - 32} y={i % 2 ? 150 : 62} width="64" height="40" rx="6" fill="rgb(255 255 255 / 0.05)" stroke={STROKE} />
        </g>
      ))}
      <path d="M190 104 C 220 70, 250 70, 270 104" fill="none" stroke={ACCENT} strokeWidth="1.6" strokeDasharray="5 5" />
    </g>
  );
}

function Seal() {
  return (
    <g fill="none" stroke={STROKE} strokeWidth="1.2" transform="translate(200 125)">
      <g className="hero-spin-slow">
        {Array.from({ length: 16 }, (_, i) => (
          <ellipse key={i} rx="96" ry="30" transform={`rotate(${i * 11.25})`} strokeOpacity="0.45" />
        ))}
      </g>
      <circle r="62" stroke={ACCENT} strokeWidth="2" />
      <circle r="52" />
      <path d="M-24 -18 H24 L-24 18 H24" stroke="rgb(255 255 255 / 0.6)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function Chart() {
  const bars = [60, 110, 80, 150, 120, 180, 140];
  return (
    <g>
      {Array.from({ length: 6 }, (_, i) => (
        <line key={i} x1="20" x2="360" y1={30 + i * 40} y2={30 + i * 40} stroke={STROKE} strokeOpacity="0.5" />
      ))}
      {bars.map((h, i) => (
        <rect key={i} x={40 + i * 46} y={230 - h} width="26" height={h} rx="4" fill={i === 5 ? TEAL : "rgb(255 255 255 / 0.12)"} />
      ))}
      <polyline points={bars.map((h, i) => `${53 + i * 46},${220 - h}`).join(" ")} fill="none" stroke={ACCENT} strokeWidth="2" />
    </g>
  );
}

const MOTIFS: Record<Motif, () => ReactNode> = {
  papers: Papers,
  constellation: Constellation,
  lens: Lens,
  timeline: Timeline,
  seal: Seal,
  chart: Chart,
};

const Scene3D = lazy(() => import("./bg/Scene3D"));

const MOTIF_SCENE: Record<Motif, SceneKind> = {
  papers: "papers",
  constellation: "network",
  lens: "lens",
  timeline: "timeline",
  seal: "seal",
  chart: "chart",
};

export function PageHero({
  title,
  lead,
  actions,
  motif,
  scene,
  kicker,
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  motif: Motif;
  /** the 3D object on the right; by default the one that matches the motif */
  scene?: SceneKind;
  kicker?: ReactNode;
  children?: ReactNode;
}) {
  const Art = MOTIFS[motif];
  const [drawn, setDrawn] = useState(false);
  // three.js is fetched only once the page has settled
  const idle = useIdle();
  return (
    <section className="relative left-1/2 right-1/2 -mx-[50vw] -mt-6 mb-8 w-screen overflow-hidden bg-night text-white sm:-mt-8">
      <Aurora className="opacity-80" />
      <NightFloor className="opacity-60" />
      <Grain className="grain-dark" />
      {/* the page's subject as a small 3D object; the drawn motif stays until it is ready, or for good without WebGL */}
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[min(600px,42%)] lg:block">
        <svg
          viewBox="0 0 380 260"
          className={clsx("absolute -right-6 top-1/2 h-[115%] -translate-y-1/2 transition-opacity duration-700", drawn && "opacity-0")}
          aria-hidden
        >
          <Art />
        </svg>
        <Suspense fallback={null}>
          {idle && <Scene3D kind={scene ?? MOTIF_SCENE[motif]} onReady={() => setDrawn(true)} className="absolute inset-0" />}
        </Suspense>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-px bg-white/10" aria-hidden />
      {/* text and buttons on the left; the right side belongs to the 3D object */}
      <div className="relative mx-auto max-w-[1480px] px-4 pb-10 pt-11 sm:px-6 md:min-h-[252px]">
        <div className="max-w-[720px] lg:max-w-[min(720px,56%)]">
          {kicker && <div className="mb-2 text-[13.5px] text-white/60">{kicker}</div>}
          <h1 className={clsx("font-serif text-[34px] font-semibold leading-tight tracking-[-0.015em] sm:text-[40px]")}>{title}</h1>
          {lead && <p className="mt-2 max-w-[64ch] text-[15.5px] leading-relaxed text-white/70">{lead}</p>}
          {children}
          {actions && <div className="relative mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </div>
    </section>
  );
}
