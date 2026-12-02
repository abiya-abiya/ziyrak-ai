/* One market: its charts with the signal list ("Grafiklar"), the inspector's desk of articles,
   signals and sellers ("Iş stoli"), and the printable report ("Hisobot"). The tab and the selected
   signal live in the URL, so a link opens the same view. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ChartLine, FileText, Network } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Desk } from "../components/desk/Desk";
import { RADAR_LEGEND, marketGraph } from "../components/desk/radarGraphs";
import { PageHero } from "../components/PageHero";
import { MarketReport } from "../components/radar/MarketReport";
import { PriceChart, RetailChart, VolumeChart } from "../components/radar/MarketCharts";
import { SignalList, sortSignals } from "../components/radar/SignalList";
import { ErrorNote, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { nextPending } from "../lib/review";
import type { Decision, RadarMarketDetail, RadarSignal } from "../lib/types";

type Tab = "charts" | "desk" | "report";
const TABS: [Tab, string, typeof ChartLine][] = [
  ["charts", "Grafiklar", ChartLine],
  ["desk", "Iş stoli", Network],
  ["report", "Hisobot", FileText],
];

const DECIDED: Record<Decision, string> = { confirmed: "Signal tasdiqlandi", rejected: "Signal rad etildi", pending: "Qaror bekor qilindi" };

function scrollToSignal(id: number) {
  document.getElementById(`signal-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

export function MarketPage() {
  const { code: raw = "" } = useParams();
  const code = decodeURIComponent(raw);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "charts") as Tab;
  const market = useQuery({ queryKey: ["radar", "market", code], queryFn: () => api.radar.market(code) });
  const affiliations = useQuery({ queryKey: ["radar", "affiliations", code], queryFn: () => api.radar.affiliations(code) });
  const [busy, setBusy] = useState<Set<string>>(new Set());

  const detail = market.data;
  const signals = useMemo(() => sortSignals(detail?.signals ?? []), [detail]);
  const fromUrl = Number(params.get("signal")) || null;
  const selectedId = signals.some((s) => s.id === fromUrl) ? fromUrl : (signals[0]?.id ?? null);
  const selected = signals.find((s) => s.id === selectedId) ?? null;

  const setView = useCallback(
    (next: { tab?: Tab; signal?: number | null }) =>
      setParams(
        (p) => {
          const out = new URLSearchParams(p);
          if (next.tab) out.set("tab", next.tab);
          if (next.signal !== undefined) {
            if (next.signal) out.set("signal", String(next.signal));
            else out.delete("signal");
          }
          return out;
        },
        { replace: true },
      ),
    [setParams],
  );
  const select = useCallback((id: number) => setView({ signal: id }), [setView]);

  /** Puts a changed signal into the cached market at once; the rest refreshes in the background. */
  const patch = useCallback(
    (updated: RadarSignal) => {
      qc.setQueryData<RadarMarketDetail>(["radar", "market", code], (old) => (old ? { ...old, signals: old.signals.map((s) => (s.id === updated.id ? updated : s)) } : old));
      qc.invalidateQueries({ queryKey: ["radar", "overview"] });
      qc.invalidateQueries({ queryKey: ["radar", "stats"] });
      qc.invalidateQueries({ queryKey: ["radar", "summary", code] });
    },
    [qc, code],
  );

  const review = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: Decision }) => api.radar.review(id, decision, signals.find((s) => s.id === id)?.note ?? ""),
    onSuccess: (updated) => {
      patch(updated);
      toast.success(DECIDED[updated.decision]);
      if (updated.decision !== "pending" && tab === "charts") {
        // on to the next open signal, so review flows without the mouse
        const list = signals.map((s) => (s.id === updated.id ? updated : s));
        const next = nextPending(list, updated.id);
        if (next)
          setTimeout(() => {
            select(next);
            scrollToSignal(next);
          }, 650);
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Qaror saqlanmadi"),
  });

  useEffect(() => {
    if (tab !== "charts") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      const k = e.key.toLowerCase();
      const i = signals.findIndex((s) => s.id === selectedId);
      if ((k === "j" || k === "k") && signals.length) {
        const s = signals[(i + (k === "j" ? 1 : -1) + signals.length) % signals.length];
        select(s.id);
        scrollToSignal(s.id);
        e.preventDefault();
      } else if ((k === "t" || k === "r") && selected?.decision === "pending" && !review.isPending) {
        review.mutate({ id: selected.id, decision: k === "t" ? "confirmed" : "rejected" });
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, signals, selectedId, selected, select, review]);

  // desk: a card is busy while its change is saved
  const run = async (nodeId: string, job: () => Promise<RadarSignal>, ok: string) => {
    setBusy((b) => new Set(b).add(nodeId));
    try {
      patch(await job());
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Saqlanmadi");
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        n.delete(nodeId);
        return n;
      });
    }
  };
  const desk = useMemo(() => (detail ? marketGraph(detail, affiliations.data ?? []) : null), [detail, affiliations.data]);
  const signalOf = (nodeId: string) => (nodeId.startsWith("signal-") ? signals.find((s) => `signal-${s.id}` === nodeId) : undefined);
  const crowded = useMemo(
    () => (desk ? desk.nodes.filter((n) => n.type === "law" && Number((n.data as { count: number }).count) > 8).map((n) => n.id) : []),
    [desk],
  );

  const period = detail?.days.length ? `${formatDate(detail.days[0])} – ${formatDate(detail.days[detail.days.length - 1])}` : "";
  const pending = signals.filter((s) => s.decision === "pending").length;
  const lead = detail
    ? `${detail.days.length} savdo kuni (${period}), ${detail.sellers.length} sotuvçi. ${
        signals.length ? `${signals.length} ta signal, ${pending} tasi inspektor qarorini kutmoqda.` : "Signal topilmagan."
      }${detail.market.synthetic_share > 0 ? " Maʼlumot sintetik: namuna dunyo." : ""}`
    : undefined;

  return (
    <>
      <div className="no-print">
        <PageHero
          motif="chart"
          kicker={
            <Link to="/radar" className="hover:text-white">
              Bozor radari
            </Link>
          }
          title={detail?.market.title ?? code}
          lead={lead}
        />
      </div>
      <ErrorNote error={market.error} />
      {market.isLoading && (
        <div className="grid place-items-center py-24">
          <Spinner className="size-6" />
        </div>
      )}
      {detail && (
        <>
          <div role="tablist" aria-label="Körinişi" className="mb-6 inline-flex w-fit rounded-full bg-sheet p-1 ring-1 ring-rule">
            {TABS.map(([k, label, Icon]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setView({ tab: k })}
                className={clsx(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium transition-colors",
                  tab === k ? "grad-tile text-white shadow-sm" : "text-ink-soft hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </button>
            ))}
          </div>

          {tab === "charts" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
              <div className="flex min-w-0 flex-col gap-6">
                <section className="rounded-[var(--radius-panel)] border border-rule bg-sheet p-5">
                  <PriceChart detail={detail} selected={selected} onSelect={select} />
                </section>
                <section className="rounded-[var(--radius-panel)] border border-rule bg-sheet p-5">
                  <VolumeChart detail={detail} selected={selected} />
                </section>
                {Object.keys(detail.retail).length > 0 && (
                  <section className="rounded-[var(--radius-panel)] border border-rule bg-sheet p-5">
                    <RetailChart detail={detail} selected={selected} />
                  </section>
                )}
                {!detail.factor_ok && (
                  <p className="text-[13px] text-amber">Dollar kursi olinmadi: ekranlar narxni kurs taʼsiridan tozalamay işladi.</p>
                )}
              </div>
              <div className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-100px)] lg:self-start lg:overflow-y-auto">
                <SignalList
                  signals={signals}
                  selectedId={selectedId}
                  onSelect={select}
                  onDecide={(id, decision) => review.mutate({ id, decision })}
                  busyId={review.isPending ? (review.variables?.id ?? null) : null}
                />
              </div>
            </div>
          )}

          {tab === "desk" && desk && (
            <Desk
              tone="teal"
              storageKey={`ziyrak.desk.market.${code}`}
              rootId="market"
              nodes={desk.nodes}
              edges={desk.edges}
              ringLabels={["Qonun moddalari", "Signallar", "Sotuvçilar"]}
              radii={[330, 660, 1000]}
              defaultCollapsed={crowded}
              legend={RADAR_LEGEND}
              title={detail.market.title}
              className="h-[calc(100dvh-150px)] min-h-[620px]"
              busy={busy}
              decisionOf={(id) => signalOf(id)?.decision ?? null}
              onDecide={(id, decision) => {
                const s = signalOf(id);
                if (s) run(id, () => api.radar.review(s.id, decision, s.note), DECIDED[decision]);
              }}
              onCutEdge={(edge) => {
                const m = desk.meta.get(edge.id);
                const s = m && signals.find((x) => x.id === m.signalId);
                if (!m || !s) return;
                run(`signal-${s.id}`, () => api.radar.setLawRefs(s.id, s.law_refs.filter((r) => r !== m.code)), "Ip uzildi: modda signaldan olib taşlandi");
              }}
              onConnectNodes={(a, b) => {
                const s = signalOf(a) ?? signalOf(b);
                const law = [a, b].find((x) => x.startsWith("law-"));
                const ref = law?.slice(4);
                // law cards are single articles: the string adds that article; other pairs stay the inspector's own
                if (!s || !ref || ref === "none") return false;
                if (s.law_refs.includes(ref)) {
                  toast.info("Bu modda allaqaçon bağlangan");
                  return true;
                }
                run(`signal-${s.id}`, () => api.radar.setLawRefs(s.id, [...s.law_refs, ref]), "Yangi ip tortildi: modda signalga qöşildi");
                return true;
              }}
              onOpenNode={(id) => {
                if (id.startsWith("seller-")) navigate(`/radar/sotuvchi/${id.slice(7)}`);
                else if (id.startsWith("signal-")) setView({ tab: "charts", signal: Number(id.slice(7)) });
              }}
            />
          )}

          {tab === "report" && <MarketReport detail={detail} affiliations={affiliations.data ?? []} period={period} />}
        </>
      )}
    </>
  );
}
