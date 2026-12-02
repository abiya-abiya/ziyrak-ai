/* Market radar overview: live collector status, four headline numbers and every market the radar
   watches, riskiest first. A row opens the market's charts, desk and report. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, FlaskConical, Radar, RefreshCw, Search, Siren, Store, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { RiskMeter } from "../components/charts/RiskMeter";
import { Sparkline } from "../components/charts/Sparkline";
import { compact, signedPct } from "../components/charts/scale";
import { AnimatedNumber, ProgressRing } from "../components/fx";
import { DialogShell } from "../components/LibraryDialogs";
import { PageHero } from "../components/PageHero";
import { Button, EmptyState, ErrorNote, Field, Input, Select, Spinner } from "../components/ui";
import { Kpi } from "../components/widgets";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import type { RadarLive, RadarMarketRow } from "../lib/types";

const PAGE = 40;
const FRESH_MS = 15 * 60_000;

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** The collector's raw error (English, with a URL) as a short reason; the full text stays in the tooltip. */
function errorHint(raw: string): string {
  const code = /\b(4\d\d|5\d\d)\b/.exec(raw)?.[1];
  if (code?.startsWith("5")) return `birja sayti xato qaytardi (${code})`;
  if (code) return `birja sayti söravni qabul qilmadi (${code})`;
  if (/timeout|timed out/i.test(raw)) return "birja sayti javob bermadi";
  if (/connect|resolve|network/i.test(raw)) return "tarmoq ulanmadi";
  return "nomaʼlum xato";
}

/** Pulses turquoise while the collector has written in the last 15 minutes; amber otherwise. */
export function LivePill({ live }: { live: RadarLive | undefined }) {
  if (!live) return null;
  const ok = live.last_ok_at ? Date.now() - new Date(live.last_ok_at).getTime() < FRESH_MS : false;
  const failing = !!live.last_error && (!live.last_ok_at || (live.last_error_at ?? "") > live.last_ok_at);
  // the last run read one page and not the other (UZEX answers each page on its own)
  const partial = !!live.last_error && live.last_error_at === live.last_ok_at;
  const page = live.last_error.startsWith("deals") ? "bitimlar" : live.last_error.startsWith("lots") ? "lotlar" : "bir";
  const text = ok
    ? `Jonli: soat ${hhmm(live.last_ok_at!)}${partial ? ` · ${page} sahifasi: ${errorHint(live.last_error)}` : ""}`
    : failing
      ? `Birjadan yiğiş töxtagan: ${errorHint(live.last_error)}${live.last_error_at ? `, soat ${hhmm(live.last_error_at)}` : ""}`
      : live.last_ok_at
        ? `Oxirgi yiğiş: ${formatDateTime(live.last_ok_at)}`
        : "Kollektor hali işga tuşmagan";
  return (
    <span
      className={clsx(
        "inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-[12.5px] font-medium ring-1",
        ok ? "bg-turquoise/15 text-[#7fe3da] ring-turquoise/40" : "bg-saffron/10 text-saffron ring-saffron/35",
      )}
      title={failing || partial ? live.last_error : undefined}
    >
      <span className="relative grid size-2 place-items-center" aria-hidden>
        {ok && <span className="absolute inline-flex size-full animate-ping rounded-full bg-glow-turquoise opacity-70" />}
        <span className={clsx("relative size-2 rounded-full", ok ? "bg-glow-turquoise" : "bg-saffron")} />
      </span>
      <span className="truncate">{text}</span>
    </span>
  );
}

function Change({ v }: { v: number | null }) {
  if (v === null || v === undefined) return <span className="text-ink-faint">—</span>;
  const up = v > 0.005;
  const down = v < -0.005;
  return (
    <span className={clsx("inline-flex items-center gap-0.5 font-semibold tnum", up ? "text-carmine" : down ? "text-turquoise" : "text-ink-soft")}>
      {up && <ArrowUpRight className="size-3.5" aria-hidden />}
      {down && <ArrowDownRight className="size-3.5" aria-hidden />}
      {signedPct(v)}
    </span>
  );
}

function Badge({ children, tone = "plain" }: { children: string; tone?: "plain" | "amber" | "turquoise" }) {
  return (
    <span
      className={clsx(
        "rounded-full px-1.5 py-px text-[11px] font-semibold",
        tone === "amber" ? "bg-amber-50 text-amber" : tone === "turquoise" ? "bg-turquoise/10 text-turquoise" : "bg-porcelain text-ink-soft",
      )}
    >
      {children}
    </span>
  );
}

const trendOf = (v: number | null) => (v === null || Math.abs(v) <= 0.005 ? "flat" : v > 0 ? "up" : "down");

function MarketRow({ m, group }: { m: RadarMarketRow; group: string }) {
  const navigate = useNavigate();
  const to = `/radar/bozor/${encodeURIComponent(m.code)}`;
  const trend = trendOf(m.change_30d);
  return (
    <tr
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("a")) navigate(to);
      }}
      className={clsx("group cursor-pointer border-t border-rule/80 transition-colors hover:bg-porcelain/60", m.signals_open > 0 && "bg-carmine-50/30")}
    >
      <td className="py-3 pl-5 pr-3">
        <Link to={to} className="font-semibold text-ink outline-none group-hover:text-cobalt focus-visible:underline">
          {m.title}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-faint">
          {group}
          {m.synthetic_share > 0 && <Badge tone="amber">{m.synthetic_share >= 0.999 ? "Sintetik" : `Sintetik ${Math.round(m.synthetic_share * 100)}%`}</Badge>}
          {m.retail && <Badge tone="turquoise">Çakana</Badge>}
          {m.auto && <Badge>Avto</Badge>}
        </div>
      </td>
      <td className="px-3 py-3 text-right tnum">
        {m.last_price === null ? (
          <span className="text-ink-faint">—</span>
        ) : (
          <>
            <span className="font-semibold text-ink">{compact(m.last_price)}</span>
            <span className="block text-[11.5px] text-ink-faint">söm{m.unit ? ` / ${m.unit}` : ""}</span>
          </>
        )}
      </td>
      <td className="hidden px-3 py-3 md:table-cell">
        <Sparkline values={m.spark} tone={trend} />
      </td>
      <td className="px-3 py-3 text-right text-[13.5px]">
        <Change v={m.change_30d} />
      </td>
      <td className="px-3 py-3">
        <RiskMeter value={m.risk} />
      </td>
      <td className="py-3 pl-3 pr-5 text-right">
        {m.signals_open ? (
          <span className="inline-flex min-w-7 items-center justify-center gap-1 rounded-full bg-carmine px-2 py-0.5 text-[12px] font-semibold text-white tnum">
            {m.signals_open}
          </span>
        ) : (
          <span className="text-[12.5px] text-ink-faint">yöq</span>
        )}
      </td>
    </tr>
  );
}

function SimulateDialog({ open, onOpenChange, markets }: { open: boolean; onOpenChange: (v: boolean) => void; markets: RadarMarketRow[] }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const choices = markets.filter((m) => !m.auto && m.last_price !== null);
  const [market, setMarket] = useState("");
  const [members, setMembers] = useState(4);
  const [jump, setJump] = useState(14);
  const chosen = market || choices[0]?.code || "";
  const run = useMutation({
    mutationFn: () => api.radar.simulate(chosen, members, jump / 100),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["radar"] });
      toast.success(`Simulyatsiya qöşildi: ${r.sellers.length} ta soxta sotuvçi, ${r.signals} ta signal`);
      onOpenChange(false);
      navigate(`/radar/bozor/${encodeURIComponent(r.market)}`);
    },
  });
  const clear = useMutation({
    mutationFn: api.radar.clearSimulation,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["radar"] });
      toast.success(`Simulyatsiya maʼlumotlari öçirildi: ${r.removed} ta yozuv`);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (chosen) run.mutate();
  };
  return (
    <DialogShell
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) run.reset();
      }}
      title="Kartel simulyatsiyasi"
      description="Tanlangan bozorga soxta sotuvçilar guruhi qöşiladi: ular bir vaqtda narxni kötaradi va hajmni kamaytiradi. Radar buni qanday tez topişini köriş uçun. Haqiqiy maʼlumotlarga tegmaydi."
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Bozor" htmlFor="sim-market">
          <Select id="sim-market" value={chosen} onChange={(e) => setMarket(e.target.value)}>
            {choices.map((m) => (
              <option key={m.code} value={m.code}>
                {m.title}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Guruh aʼzolari: ${members} ta`} htmlFor="sim-members">
            <input id="sim-members" type="range" min={3} max={8} value={members} onChange={(e) => setMembers(Number(e.target.value))} className="w-full accent-cobalt" />
          </Field>
          <Field label={`Narx sakraşi: +${jump}%`} htmlFor="sim-jump">
            <input id="sim-jump" type="range" min={5} max={50} value={jump} onChange={(e) => setJump(Number(e.target.value))} className="w-full accent-cobalt" />
          </Field>
        </div>
        <ErrorNote error={run.error ?? clear.error} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
          <Button type="button" variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} loading={clear.isPending} onClick={() => clear.mutate()}>
            Simulyatsiyani tozalaş
          </Button>
          <Button type="submit" variant="primary" loading={run.isPending} disabled={!chosen} icon={<FlaskConical className="size-4" aria-hidden />}>
            Simulyatsiya qiliş
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

export function RadarPage() {
  const qc = useQueryClient();
  const overview = useQuery({ queryKey: ["radar", "overview"], queryFn: api.radar.overview, refetchInterval: 30_000 });
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [onlySignals, setOnlySignals] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [simOpen, setSimOpen] = useState(false);

  const scan = useMutation({
    mutationFn: api.radar.scan,
    onSuccess: (r) => {
      toast.success(r.started ? "Tekşiriş boşlandi: natija bir neça soniyada çiqadi" : "Tekşiriş allaqaçon ketmoqda");
      for (const ms of [3_000, 10_000, 25_000]) setTimeout(() => qc.invalidateQueries({ queryKey: ["radar"] }), ms);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Tekşiriş boşlanmadi"),
  });

  const data = overview.data;
  const groups = data?.groups ?? {};
  const markets = useMemo(() => data?.markets ?? [], [data]);
  const presentGroups = useMemo(() => [...new Set(markets.map((m) => m.group))].sort((a, b) => (groups[a] ?? a).localeCompare(groups[b] ?? b)), [markets, groups]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return markets.filter((m) => (!q || m.title.toLowerCase().includes(q) || m.code.includes(q)) && (!group || m.group === group) && (!onlySignals || m.signals_open > 0));
  }, [markets, query, group, onlySignals]);

  const t = data?.totals;
  const decided = t?.reviewed ?? 0;
  const all = decided + (t?.signals_open ?? 0);
  const synthetic = markets.some((m) => m.synthetic_share > 0);

  return (
    <>
      <PageHero
        motif="chart"
        scene="network"
        kicker="Bozor radari"
        title="Butun bozor, jonli kuzatuv"
        lead="Birja lotlari va bitimlari, çakana narxlar: har kuni barça bozorlar tekşiriladi. Parallel narx, narx qotişi, hajmni uşlab qoliş va ustun mavqe belgilari Raqobat töğrisidagi qonunning moddalari bilan körsatiladi."
        actions={
          <>
            <button
              onClick={() => scan.mutate()}
              disabled={scan.isPending}
              className="btn-shine inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-saffron to-saffron-deep px-5 text-[14px] font-semibold text-night disabled:opacity-60"
            >
              <RefreshCw className={clsx("size-4", scan.isPending && "animate-spin")} aria-hidden /> Qayta tekşiriş
            </button>
            {data?.live.demo && (
              <button
                onClick={() => setSimOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 px-4 text-[14px] font-medium text-white transition-colors hover:bg-white/10"
              >
                <FlaskConical className="size-4" aria-hidden /> Simulyatsiya
              </button>
            )}
          </>
        }
      >
        <div className="mt-4">
          <LivePill live={data?.live} />
        </div>
      </PageHero>

      <ErrorNote error={overview.error} />
      {overview.isLoading && (
        <div className="grid place-items-center py-24">
          <Spinner className="size-6" />
        </div>
      )}

      {data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi icon={<Store className="size-4" aria-hidden />} label="Kuzatuvdagi bozorlar" foot={`${t?.sellers ?? 0} ta sotuvçi`}>
            <AnimatedNumber value={t?.markets ?? 0} className="text-[34px] font-semibold leading-none" />
          </Kpi>
          <Kpi icon={<Radar className="size-4" aria-hidden />} label="Bugungi lotlar" delay={0.05} foot={data.live.last_ok_at ? `Oxirgi yiğiş: ${formatDateTime(data.live.last_ok_at)}` : "Birjadan jonli yiğiş hali bölmagan"}>
            <AnimatedNumber value={t?.lots_today ?? 0} className="text-[34px] font-semibold leading-none" />
          </Kpi>
          <Kpi icon={<Siren className="size-4" aria-hidden />} label="Oçiq signallar" delay={0.1} foot="Inspektor qarorini kutmoqda">
            <AnimatedNumber value={t?.signals_open ?? 0} className={clsx("text-[34px] font-semibold leading-none", t?.signals_open ? "text-carmine" : "text-turquoise")} />
          </Kpi>
          <Kpi icon={<Radar className="size-4" aria-hidden />} label="Inspektor körib çiqqan" delay={0.15}>
            <div className="flex items-center gap-4">
              <ProgressRing value={decided} max={all} size={58} stroke={7} className="text-cobalt">
                <span className="text-[13px] font-semibold">{all ? Math.round((decided / all) * 100) : 0}%</span>
              </ProgressRing>
              <p className="text-[13px] leading-snug text-ink-soft">
                <span className="font-semibold text-ink">{decided}</span> ta qaror,
                <br />
                <span className="font-semibold text-ink">{t?.signals_open ?? 0}</span> ta kutilmoqda
              </p>
            </div>
          </Kpi>
        </div>
      )}

      {data && !markets.length && (
        <section className="rounded-[var(--radius-panel)] border border-rule bg-sheet">
          <EmptyState icon={<Radar className="size-7" />} title="Hali bozor maʼlumoti yöq">
            <p>
              Namuna dunyo uçun <code className="rounded bg-porcelain px-1.5 py-0.5 text-[13px]">python manage.py radar_seed --synthetic</code>, birjadan jonli yiğiş uçun{" "}
              <code className="rounded bg-porcelain px-1.5 py-0.5 text-[13px]">python manage.py radar_collect --loop --scan</code> buyruğini işga tuşiring.
            </p>
          </EmptyState>
        </section>
      )}

      {!!markets.length && (
        <section className="overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sheet shadow-[0_18px_40px_-34px_rgb(22_33_59/0.45)]">
          <div className="flex flex-wrap items-center gap-3 border-b border-rule px-5 py-4">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
              <Input value={query} onChange={(e) => (setQuery(e.target.value), setShown(PAGE))} placeholder="Tovar yoki bozor nomi" className="pl-9" aria-label="Bozorlarni qidiriş" />
            </div>
            <Select value={group} onChange={(e) => (setGroup(e.target.value), setShown(PAGE))} aria-label="Tovar guruhi" className="w-auto min-w-[200px]">
              <option value="">Barça guruhlar</option>
              {presentGroups.map((g) => (
                <option key={g} value={g}>
                  {groups[g] ?? g}
                </option>
              ))}
            </Select>
            <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[13.5px] text-ink-soft">
              <input type="checkbox" checked={onlySignals} onChange={(e) => (setOnlySignals(e.target.checked), setShown(PAGE))} className="size-4 accent-carmine" />
              Faqat signallisi
            </label>
            <span className="ml-auto text-[13px] text-ink-faint tnum">
              {rows.length} / {markets.length} bozor
            </span>
          </div>
          {synthetic && (
            <p className="border-b border-amber/20 bg-amber-50/70 px-5 py-2 text-[12.5px] text-amber">
              «Sintetik» belgili bozorlarda maʼlumot öylab topilgan namuna dunyodan: körgazma va sinov uçun, haqiqiy sotuvçilar haqida emas.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[14px]">
              <thead>
                <tr className="text-left text-[12px] font-semibold text-ink-faint">
                  <th scope="col" className="py-2.5 pl-5 pr-3 font-semibold">
                    Bozor
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                    Oxirgi narx
                  </th>
                  <th scope="col" className="hidden px-3 py-2.5 font-semibold md:table-cell">
                    30 kun
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                    Özgariş
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Xavf
                  </th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 text-right font-semibold">
                    Signallar
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, shown).map((m) => (
                  <MarketRow key={m.code} m={m} group={groups[m.group] ?? m.group} />
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && <p className="px-5 py-10 text-center text-[14px] text-ink-soft">Bu filtrga mos bozor yöq.</p>}
          {rows.length > shown && (
            <div className="border-t border-rule px-5 py-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => setShown((s) => s + PAGE)}>
                Yana {Math.min(PAGE, rows.length - shown)} ta bozor
              </Button>
            </div>
          )}
        </section>
      )}

      {data?.live.demo && <SimulateDialog open={simOpen} onOpenChange={setSimOpen} markets={markets} />}
    </>
  );
}
