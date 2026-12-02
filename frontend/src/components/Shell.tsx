import * as Tooltip from "@radix-ui/react-tooltip";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { api } from "../lib/api";
import { llmLabel } from "../lib/labels";
import { useSelection } from "../lib/selection";
import { MeshBackdrop } from "./bg/Backdrop";
import { Logo } from "./Logo";

export function Seal({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="var(--color-cobalt)" />
      <path
        d="M9 10.5h14L11.5 21.5H23"
        fill="none"
        stroke="var(--color-saffron)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NavItem({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        clsx(
          "relative flex h-14 items-center px-1 text-[14.5px] transition-colors",
          isActive ? "font-semibold text-ink" : "text-ink-soft hover:text-ink",
        )
      }
    >
      {({ isActive }) => (
        <>
          {children}
          {isActive && (
            <motion.span
              layoutId="nav-underline"
              className="grad-tile absolute inset-x-0 -bottom-px h-[3px] rounded-t-full"
              transition={{ type: "spring", stiffness: 500, damping: 40 }}
            />
          )}
        </>
      )}
    </NavLink>
  );
}

function LlmPill() {
  const { data } = useQuery({ queryKey: ["meta"], queryFn: api.meta, staleTime: 60_000 });
  const { short, hint } = llmLabel(data?.llm);
  const live = data?.llm?.startsWith("claude");
  return (
    <Tooltip.Root delayDuration={150}>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-2 rounded-full border border-rule bg-sheet px-3 text-[13px] text-ink-soft"
        >
          <span className={clsx("size-2 rounded-full", live ? "bg-turquoise" : "bg-amber-bar")} aria-hidden />
          {short}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="bottom"
          align="end"
          sideOffset={8}
          className="z-50 max-w-[300px] rounded-[var(--radius-ctl)] bg-ink px-3 py-2 text-[13px] leading-snug text-white shadow-[var(--shadow-overlay)]"
        >
          {hint}
          {data && <span className="mt-1 block text-white/70">Qonun bazasi: {data.n_articles} modda, 5 ta qonun.</span>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { docId, versionId } = useSelection();
  return (
    <Tooltip.Provider>
      <div className="min-h-dvh">
        <MeshBackdrop fixed />
        <header className="app-header sticky top-0 z-30 border-b border-rule bg-sheet/95 backdrop-blur supports-[backdrop-filter]:bg-sheet/85">
          <div className="mx-auto flex max-w-[1480px] items-center gap-4 px-4 sm:gap-8 sm:px-6">
            <NavLink to="/" className="flex items-center gap-2.5 py-3" aria-label="Ziyrak AI, boş sahifa">
              <Logo className="size-9" />
              <span className="hidden text-[17px] font-semibold tracking-[-0.01em] sm:inline">Ziyrak AI</span>
            </NavLink>
            <nav className="no-scrollbar flex min-w-0 items-center gap-5 overflow-x-auto sm:gap-6" aria-label="Asosiy bölimlar">
              <NavItem to="/radar">Radar</NavItem>
              <NavItem to="/hujjatlar">Hujjatlar</NavItem>
              <NavItem to="/kolleksiyalar">Kolleksiyalar</NavItem>
              <NavItem to={versionId ? `/tahlil/${versionId}` : "/tahlil"}>Tahlil</NavItem>
              <NavItem to={docId ? `/ozgarishlar/${docId}` : "/ozgarishlar"}>Özgarişlar</NavItem>
              <NavItem to={versionId ? `/korsatma/${versionId}` : "/korsatma"}>Körsatma</NavItem>
              <NavItem to="/statistika">Statistika</NavItem>
            </nav>
            <div className="ml-auto hidden sm:block">
              <LlmPill />
            </div>
          </div>
          <div className="tile-stripe h-[2px] opacity-80" aria-hidden />
        </header>
        <main className="mx-auto max-w-[1480px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">{children}</main>
      </div>
    </Tooltip.Provider>
  );
}
