import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarClock, FileStack, ScanSearch } from "lucide-react";
import type { ReactNode } from "react";
import { api } from "../lib/api";
import { SEVERITY_TONE } from "../lib/labels";
import type { Severity } from "../lib/types";
import { AnimatedNumber, ProgressRing, Reveal, SpotlightCard } from "./fx";

export function Kpi({
  icon,
  label,
  children,
  foot,
  delay = 0,
  className,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  foot?: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <Reveal delay={delay} className="h-full">
      <SpotlightCard
        className={clsx(
          "grad-border h-full overflow-hidden rounded-[var(--radius-panel)] bg-sheet p-5 shadow-[0_1px_0_rgb(22_33_59/0.04),0_18px_40px_-32px_rgb(22_33_59/0.45)]",
          className,
        )}
      >
        <div className="flex items-center gap-2.5 text-[13.5px] text-ink-soft">
          <span className="grad-tile grid size-7 place-items-center rounded-lg text-white shadow-[0_6px_14px_-6px_rgb(31_63_143/0.6)]">
            {icon}
          </span>
          {label}
        </div>
        <div className="mt-3">{children}</div>
        {foot && <div className="mt-3 text-[12.5px] text-ink-faint">{foot}</div>}
      </SpotlightCard>
    </Reveal>
  );
}

export function SeverityMiniBar({ data }: { data: Partial<Record<Severity, number>> }) {
  const order: Severity[] = ["high", "medium", "low"];
  const total = order.reduce((s, k) => s + (data[k] ?? 0), 0);
  if (!total) return <div className="h-1.5 rounded-full bg-porcelain" />;
  return (
    <div className="flex h-1.5 gap-[2px] overflow-hidden rounded-full" aria-hidden>
      {order.map((k) => (data[k] ? <span key={k} className={SEVERITY_TONE[k].bar} style={{ flexGrow: data[k] }} /> : null))}
    </div>
  );
}

/** The four numbers an inspector checks first. */
export function KpiRow() {
  const { data } = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 10_000 });
  const t = data?.totals;
  const dec = data?.by_decision ?? {};
  const reviewed = (dec.confirmed ?? 0) + (dec.rejected ?? 0);
  const total = reviewed + (dec.pending ?? 0);
  const violations = t?.notice_violations ?? 0;
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi icon={<FileStack className="size-4" aria-hidden />} label="Kuzatuvdagi hujjatlar" foot={`${t?.versions ?? 0} ta tahrir saqlangan`}>
        <AnimatedNumber value={t?.documents ?? 0} className="text-[34px] font-semibold leading-none" />
      </Kpi>
      <Kpi icon={<ScanSearch className="size-4" aria-hidden />} label="Adolatsiz bandlar" delay={0.05} foot={`${t?.clauses ?? 0} ta band tekşirildi`}>
        <AnimatedNumber value={t?.unfair ?? 0} className="text-[34px] font-semibold leading-none text-carmine" />
        <div className="mt-3">
          <SeverityMiniBar data={data?.by_severity ?? {}} />
        </div>
      </Kpi>
      <Kpi icon={<ScanSearch className="size-4" aria-hidden />} label="Inspektor körib çiqqan" delay={0.1}>
        <div className="flex items-center gap-4">
          <ProgressRing value={reviewed} max={total} size={58} stroke={7} className="text-cobalt">
            <span className="text-[13px] font-semibold">{total ? Math.round((reviewed / total) * 100) : 0}%</span>
          </ProgressRing>
          <p className="text-[13px] leading-snug text-ink-soft">
            <span className="font-semibold text-ink">{reviewed}</span> ta qaror,
            <br />
            <span className="font-semibold text-ink">{dec.pending ?? 0}</span> ta kutilmoqda
          </p>
        </div>
      </Kpi>
      <Kpi
        icon={<CalendarClock className="size-4" aria-hidden />}
        label="15 kun qoidasi"
        delay={0.15}
        foot={violations ? "Şartlar özgarişi keç eʼlon qilingan tahrirlar" : "Barça tahrirlar muddatida eʼlon qilingan"}
      >
        <AnimatedNumber
          value={violations}
          className={clsx("text-[34px] font-semibold leading-none", violations ? "text-carmine" : "text-turquoise")}
        />
        <span className="ml-2 text-[13.5px] text-ink-soft">ta buziliş</span>
      </Kpi>
    </div>
  );
}
