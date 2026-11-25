import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Building2, Check, ExternalLink, FileSearch, FileText, Keyboard, MessageSquarePlus, Network, Play, RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Desk } from "../components/desk/Desk";
import { analysisGraph } from "../components/desk/graphs";
import type { CiteMeta } from "../components/desk/graphs";
import { ArticlePicker, SourceOverlay } from "../components/desk/panels";
import { ProgressRing } from "../components/fx";
import { PageHero } from "../components/PageHero";
import { LawCitation, SeverityBadge, Stamp } from "../components/review";
import { Button, EmptyState, ErrorNote, Progress, Select, Spinner, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { formatDate, formatDateTime, sortFindings } from "../lib/format";
import { splitByQuote } from "../lib/highlight";
import { RUN_LABEL, SEVERITY_LABEL, SEVERITY_TONE } from "../lib/labels";
import { nextPending } from "../lib/review";
import { useSelection } from "../lib/selection";
import type { Clause, Decision, Finding, Severity, Version } from "../lib/types";

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function scrollToId(id: string, block: ScrollLogicalPosition = "center") {
  document.getElementById(id)?.scrollIntoView({ block, behavior: reduceMotion() ? "auto" : "smooth" });
}

/* ---------------------------------------------------------------- header */

function RunControl({ version }: { version: Version }) {
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: () => api.analyze(version.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["version", version.id] });
      qc.invalidateQueries({ queryKey: ["clauses", version.id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Tahlilni boşlab bölmadi"),
  });
  const { run_status: status, progress } = version;
  if (status === "running") {
    return (
      <div className="flex w-full min-w-[260px] flex-col gap-2 sm:w-72" aria-live="polite">
        <div className="flex items-center justify-between text-[13.5px]">
          <span className="inline-flex items-center gap-2 font-medium text-cobalt">
            <Spinner className="text-cobalt" /> Bandlar tekşirilmoqda
          </span>
          <span className="tnum text-ink-soft">
            {progress.analyzed} / {progress.clauses || "…"}
          </span>
        </div>
        <Progress value={progress.analyzed} max={progress.clauses} />
      </div>
    );
  }
  const label = status === "none" ? "Tahlil qiliş" : status === "partial" ? "Tahlilni davom ettiriş" : "Qayta tekşiriş";
  return (
    <Button
      variant={status === "done" ? "outline" : "primary"}
      icon={status === "done" ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
      loading={run.isPending}
      onClick={() => run.mutate()}
      title={status === "done" ? "Faqat hali tekşirilmagan bandlar tahlil qilinadi" : undefined}
    >
      {label}
    </Button>
  );
}

function Summary({ findings, version }: { findings: Finding[]; version: Version }) {
  const unfair = findings.filter((f) => f.unfair);
  const by = (s: Severity) => unfair.filter((f) => f.severity === s && f.decision !== "rejected").length;
  const confirmed = unfair.filter((f) => f.decision === "confirmed").length;
  const rejected = unfair.filter((f) => f.decision === "rejected").length;
  const pending = unfair.length - confirmed - rejected;
  const cost = version.run_info?.cost_usd;
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-rule pt-4 text-[14px]">
      <div className="flex items-center gap-3">
        <ProgressRing value={confirmed + rejected} max={unfair.length} size={46} stroke={5} className="text-cobalt">
          <span className="text-[11.5px] font-semibold">
            {unfair.length ? Math.round(((confirmed + rejected) / unfair.length) * 100) : 0}%
          </span>
        </ProgressRing>
        <div className="flex items-baseline gap-2">
          <span className="text-[22px] font-semibold">{unfair.length}</span>
          <span className="text-ink-soft">adolatsiz band</span>
        </div>
      </div>
      <div className="flex items-center gap-4">
        {(["high", "medium", "low"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5 text-ink-soft">
            <span className={clsx("size-2 rounded-full", SEVERITY_TONE[s].bar)} aria-hidden />
            {SEVERITY_LABEL[s]} <span className="font-semibold text-ink tnum">{by(s)}</span>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-4 text-ink-soft">
        <span>
          Tasdiqlangan <span className="font-semibold text-turquoise tnum">{confirmed}</span>
        </span>
        <span>
          Rad etilgan <span className="font-semibold text-ink tnum">{rejected}</span>
        </span>
        <span>
          Kutilmoqda <span className="font-semibold text-ink tnum">{pending}</span>
        </span>
      </div>
      <div className="ml-auto text-[13px] text-ink-faint">
        {RUN_LABEL[version.run_status]}
        {version.run_info?.finished_at && <>, {formatDateTime(version.run_info.finished_at)}</>}
        {typeof cost === "number" && cost > 0 && <>, AI xarajati ${cost.toFixed(2)}</>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- reader */

function ClauseBlock({
  clause,
  finding,
  selected,
  onSelect,
}: {
  clause: Clause;
  finding?: Finding;
  selected: boolean;
  onSelect: (f: Finding) => void;
}) {
  const flagged = finding && finding.unfair && finding.decision !== "rejected";
  const parts = flagged ? splitByQuote(clause.text, finding.quote) : [{ text: clause.text, mark: false }];
  const tone = flagged && finding.severity ? SEVERITY_TONE[finding.severity] : null;
  return (
    <div
      id={`clause-${clause.id}`}
      onClick={finding?.unfair ? () => onSelect(finding) : undefined}
      className={clsx(
        "relative scroll-mt-28 rounded-[4px] py-2 pl-7 pr-3 transition-colors",
        finding?.unfair && "cursor-pointer",
        selected ? "bg-cobalt-50/70" : finding?.unfair && "hover:bg-porcelain/70",
      )}
    >
      {tone && <span className={clsx("absolute bottom-2 left-1.5 top-2 w-[3px] rounded-full", tone.bar)} aria-hidden />}
      {finding?.unfair && finding.decision === "rejected" && (
        <span className="absolute bottom-2 left-1.5 top-2 w-[3px] rounded-full border-l-[3px] border-dotted border-rule-strong" aria-hidden />
      )}
      {finding?.decision === "confirmed" && (
        <Check className="absolute -left-1 top-2.5 size-3.5 text-turquoise" aria-label="Tasdiqlangan" />
      )}
      <p className="doc-text whitespace-pre-line">
        {parts.map((p, i) =>
          p.mark ? (
            <mark key={`${i}-${selected}`} className={clsx("marker text-inherit", selected && "marker-draw")}>
              {p.text}
            </mark>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

function Reader({
  clauses,
  byClause,
  selectedId,
  onSelect,
  loading,
  running,
}: {
  clauses: Clause[];
  byClause: Map<string, Finding>;
  selectedId: number | null;
  onSelect: (f: Finding) => void;
  loading: boolean;
  running: boolean;
}) {
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const flaggedCount = clauses.filter((c) => byClause.get(c.id)?.unfair).length;
  const shown = onlyFlagged ? clauses.filter((c) => byClause.get(c.id)?.unfair) : clauses;
  return (
    <section aria-label="Hujjat matni" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          Hujjat matni <span className="font-normal text-ink-faint tnum">{clauses.length} band</span>
        </h2>
        <div role="tablist" aria-label="Körinişi" className="inline-flex rounded-[var(--radius-ctl)] bg-sheet p-0.5 ring-1 ring-rule">
          {[
            [false, "Butun matn"],
            [true, `Belgilangan bandlar (${flaggedCount})`],
          ].map(([val, label]) => (
            <button
              key={String(val)}
              role="tab"
              aria-selected={onlyFlagged === val}
              onClick={() => setOnlyFlagged(val as boolean)}
              className={clsx(
                "h-7 rounded-[5px] px-2.5 text-[13px] font-medium transition-colors",
                onlyFlagged === val ? "bg-cobalt text-white" : "text-ink-soft hover:text-ink",
              )}
            >
              {label as string}
            </button>
          ))}
        </div>
      </div>
      <div className="relative overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sheet px-4 py-6 shadow-[0_1px_0_rgb(22_33_59/0.04)] sm:px-8 sm:py-9">
        {running && <div className="scan-beam" aria-hidden />}
        {loading ? (
          <div className="flex items-center gap-2 text-ink-soft">
            <Spinner /> Matn yuklanmoqda
          </div>
        ) : clauses.length === 0 ? (
          <p className="text-[14.5px] text-ink-soft">
            Matn hali bandlarga ajratilmagan. Tahlil boşlanganda hujjat avtomatik bandlarga bölinadi.
          </p>
        ) : (
          <div className="mx-auto flex max-w-[72ch] flex-col gap-0.5">
            {shown.map((c) => {
              const f = byClause.get(c.id);
              return <ClauseBlock key={c.id} clause={c} finding={f} selected={!!f && f.id === selectedId} onSelect={onSelect} />;
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- findings */

function FindingItem({
  f,
  selected,
  onSelect,
  onDecide,
  busy,
}: {
  f: Finding;
  selected: boolean;
  onSelect: () => void;
  onDecide: (d: Decision, note: string) => void;
  busy: boolean;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(f.note);
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      id={`finding-${f.id}`}
      className={clsx(
        "relative scroll-mt-4 px-5 py-5 transition-colors",
        // decided findings carry their colour on the left edge and a light tint
        f.decision === "confirmed" && "border-l-4 border-l-verdict-green",
        f.decision === "rejected" && "border-l-4 border-l-verdict-red",
        selected
          ? "bg-cobalt-50/60"
          : f.decision === "confirmed"
            ? "bg-verdict-green-50/60"
            : f.decision === "rejected"
              ? "bg-verdict-red-50/60"
              : "hover:bg-porcelain/50",
        f.decision === "rejected" && "opacity-80",
      )}
    >
      <button type="button" onClick={onSelect} className="block w-full text-left">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={f.severity} />
          <span className="text-[14.5px] font-semibold leading-snug">{f.category_label}</span>
        </div>
        <blockquote className="mt-3 border-l-2 border-saffron pl-3 font-serif text-[14.5px] leading-[1.6] text-ink">
          {f.clause.number && <span className="mr-1 text-ink-faint">{f.clause.number}.</span>}«{f.quote}»
        </blockquote>
      </button>
      {f.rationale && <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">{f.rationale}</p>}
      {f.laws.length > 0 && (
        <div className="mt-3 flex flex-col gap-1">
          {f.laws.map((l) => (
            <LawCitation key={l.id} law={l} />
          ))}
        </div>
      )}
      {f.note && f.decision !== "pending" && (
        <p className="mt-3 rounded-[var(--radius-ctl)] bg-porcelain px-3 py-2 text-[13.5px] text-ink-soft">
          <span className="font-medium text-ink">Izoh:</span> {f.note}
        </p>
      )}
      {f.decision === "pending" ? (
        <div className="mt-4 flex flex-col gap-2">
          {noteOpen && (
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Qaror uçun izoh (ixtiyoriy)"
              className="min-h-16 text-[14px]"
              autoFocus
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="confirm" icon={<Check className="size-4" aria-hidden />} disabled={busy} onClick={() => onDecide("confirmed", note)}>
              Tasdiqlaş
            </Button>
            <Button size="sm" variant="outline" icon={<X className="size-4" aria-hidden />} disabled={busy} onClick={() => onDecide("rejected", note)}>
              Rad etiş
            </Button>
            {!noteOpen && (
              <Button size="sm" variant="ghost" icon={<MessageSquarePlus className="size-4" aria-hidden />} onClick={() => setNoteOpen(true)}>
                Izoh
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex items-end justify-between gap-4">
          <button
            type="button"
            onClick={() => onDecide("pending", "")}
            disabled={busy}
            className="text-[13px] text-ink-faint underline decoration-rule-strong underline-offset-2 hover:text-ink"
          >
            Qarorni bekor qiliş
          </button>
          <Stamp decision={f.decision} date={f.reviewed_at} />
        </div>
      )}
    </motion.li>
  );
}

type Filter = "all" | Severity | "pending";

function FindingsPanel({
  findings,
  selectedId,
  onSelect,
  versionId,
  status,
}: {
  findings: Finding[];
  selectedId: number | null;
  onSelect: (f: Finding) => void;
  versionId: number;
  status: Version["run_status"];
}) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const unfair = useMemo(() => sortFindings(findings.filter((f) => f.unfair)), [findings]);
  const fair = findings.filter((f) => !f.unfair).length;
  const shown = unfair.filter((f) =>
    filter === "all" ? true : filter === "pending" ? f.decision === "pending" : f.severity === filter,
  );
  const review = useMutation({
    mutationFn: ({ id, decision, note }: { id: number; decision: Decision; note: string }) => api.review(id, decision, note),
    onSuccess: (updated) => {
      qc.setQueryData<Finding[]>(["findings", versionId], (old) => old?.map((f) => (f.id === updated.id ? updated : f)));
      qc.invalidateQueries({ queryKey: ["version", versionId] });
      qc.invalidateQueries({ queryKey: ["documents"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      if (updated.decision !== "pending") {
        // move on to the next open finding so review flows without scrolling
        const list = unfair.map((f) => (f.id === updated.id ? updated : f));
        const next = nextPending(list, updated.id);
        const target = list.find((f) => f.id === next);
        if (target) {
          setTimeout(() => {
            onSelect(target);
            scrollToId(`finding-${target.id}`, "nearest");
          }, 650);
        }
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Qaror saqlanmadi"),
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || el?.closest("input, textarea, select, [contenteditable=true]")) return;
      const key = e.key.toLowerCase();
      const idx = shown.findIndex((f) => f.id === selectedId);
      if (key === "j" || key === "k") {
        if (!shown.length) return;
        const nextIdx = idx < 0 ? 0 : (idx + (key === "j" ? 1 : -1) + shown.length) % shown.length;
        const f = shown[nextIdx];
        onSelect(f);
        scrollToId(`finding-${f.id}`, "nearest");
        e.preventDefault();
      } else if ((key === "t" || key === "r") && idx >= 0 && !review.isPending) {
        const f = shown[idx];
        if (f.decision === "pending") review.mutate({ id: f.id, decision: key === "t" ? "confirmed" : "rejected", note: "" });
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, selectedId, onSelect, review]);
  const chips: [Filter, string, number][] = [
    ["all", "Hammasi", unfair.length],
    ["high", "Yuqori", unfair.filter((f) => f.severity === "high").length],
    ["medium", "Örta", unfair.filter((f) => f.severity === "medium").length],
    ["low", "Past", unfair.filter((f) => f.severity === "low").length],
    ["pending", "Körib çiqilmagan", unfair.filter((f) => f.decision === "pending").length],
  ];
  return (
    <aside aria-label="Topilmalar" className="min-w-0 lg:sticky lg:top-[76px] lg:self-start">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Topilmalar</h2>
        {fair > 0 && <span className="text-[13px] text-ink-faint tnum">yana {fair} band adolatli deb topildi</span>}
      </div>
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sheet">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-rule px-4 py-3">
          {chips.map(([key, label, n]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={clsx(
                "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors",
                filter === key ? "bg-ink text-white" : "bg-porcelain text-ink-soft hover:text-ink",
              )}
            >
              {label}
              <span className={clsx("tnum", filter === key ? "text-white/70" : "text-ink-faint")}>{n}</span>
            </button>
          ))}
        </div>
        {unfair.length > 0 && (
          <p className="flex items-center gap-2 border-b border-rule bg-porcelain/50 px-4 py-2 text-[12.5px] text-ink-faint">
            <Keyboard className="size-3.5" aria-hidden />
            <span>
              <kbd className="rounded border border-rule-strong bg-sheet px-1 font-sans text-[11.5px] text-ink">J</kbd>{" "}
              <kbd className="rounded border border-rule-strong bg-sheet px-1 font-sans text-[11.5px] text-ink">K</kbd> keyingi va oldingi,{" "}
              <kbd className="rounded border border-rule-strong bg-sheet px-1 font-sans text-[11.5px] text-ink">T</kbd> tasdiqlaş,{" "}
              <kbd className="rounded border border-rule-strong bg-sheet px-1 font-sans text-[11.5px] text-ink">R</kbd> rad etiş
            </span>
          </p>
        )}
        <div className="scroll-thin max-h-none overflow-y-auto lg:max-h-[calc(100dvh-230px)]">
          {unfair.length === 0 ? (
            <EmptyState
              icon={<FileSearch className="size-6" />}
              title={status === "done" ? "Adolatsiz band topilmadi" : status === "running" ? "Tahlil ketmoqda" : "Topilmalar hali yöq"}
            >
              {status === "done"
                ? "Barça bandlar tekşirildi. Hujjatni qölda ham körib çiqiş mumkin."
                : status === "running"
                  ? "Şubhali bandlar topilişi bilan şu yerda paydo böladi."
                  : "Tahlil qiliş tugmasini bosing. Hujjat bandlarga ajratiladi, har bir band qonun moddalari bilan soliştiriladi."}
            </EmptyState>
          ) : shown.length === 0 ? (
            <p className="px-5 py-8 text-[14px] text-ink-soft">Bu filtr böyiça topilma yöq.</p>
          ) : (
            <ul className="divide-y divide-rule">
              {shown.map((f) => (
                <FindingItem
                  key={f.id}
                  f={f}
                  selected={f.id === selectedId}
                  onSelect={() => onSelect(f)}
                  busy={review.isPending && review.variables?.id === f.id}
                  onDecide={(decision, note) => review.mutate({ id: f.id, decision, note })}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------- page */

function PickDocument() {
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.documents });
  const { select } = useSelection();
  const navigate = useNavigate();
  const withVersion = (docs.data ?? []).filter((d) => d.latest_version);
  return (
    <div className="rounded-[var(--radius-panel)] border border-rule bg-sheet">
      <EmptyState icon={<FileSearch className="size-7" />} title="Tahlil uçun hujjat tanlang">
        Quyidagi röyxatdan hujjatni tanlang yoki{" "}
        <Link className="font-medium text-cobalt underline underline-offset-2" to="/hujjatlar">
          yangi hujjat qöşing
        </Link>
        .
      </EmptyState>
      {withVersion.length > 0 && (
        <ul className="divide-y divide-rule border-t border-rule">
          {withVersion.map((d) => (
            <li key={d.id}>
              <button
                className="flex w-full items-center justify-between gap-4 px-8 py-4 text-left hover:bg-cobalt-50/40"
                onClick={() => {
                  select(d.id, d.latest_version!.id);
                  navigate(`/tahlil/${d.latest_version!.id}`);
                }}
              >
                <span>
                  <span className="font-semibold">{d.company}</span>
                  <span className="ml-2 text-ink-soft">{d.title}</span>
                </span>
                <span className="text-[13px] text-ink-faint">{formatDate(d.latest_version!.fetched_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AnalysisPage() {
  const { versionId: param } = useParams();
  const vid = param ? Number(param) : null;
  const navigate = useNavigate();
  const { select } = useSelection();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [view, setView] = useState<"board" | "reader">("board");
  const [sourceOpen, setSourceOpen] = useState<number | null>(null);
  const [picker, setPicker] = useState<{ findingId: number; sourceId: number; title: string; clause: string } | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const lastStatus = useRef<string | null>(null);
  const qc = useQueryClient();

  const version = useQuery({
    queryKey: ["version", vid],
    queryFn: () => api.version(vid!),
    enabled: vid !== null,
    refetchInterval: (q) => (q.state.data?.run_status === "running" ? 1200 : false),
  });
  const running = version.data?.run_status === "running";
  const clauses = useQuery({
    queryKey: ["clauses", vid],
    queryFn: () => api.clauses(vid!),
    enabled: vid !== null,
    refetchInterval: running ? 2500 : false,
  });
  const findings = useQuery({
    queryKey: ["findings", vid],
    queryFn: () => api.findings(vid!),
    enabled: vid !== null,
    refetchInterval: running ? 1500 : false,
  });
  const docId = version.data?.doc_id;
  const versions = useQuery({
    queryKey: ["versions", docId],
    queryFn: () => api.versions(docId!),
    enabled: !!docId,
  });

  useEffect(() => {
    if (vid && docId) select(docId, vid);
  }, [vid, docId, select]);

  // Announce the end of a run once.
  useEffect(() => {
    const s = version.data?.run_status ?? null;
    if (lastStatus.current === "running" && s && s !== "running") {
      qc.invalidateQueries({ queryKey: ["findings", vid] });
      qc.invalidateQueries({ queryKey: ["clauses", vid] });
      qc.invalidateQueries({ queryKey: ["documents"] });
      if (s === "done") toast.success("Tahlil tugadi");
      else toast.warning("Tahlil toxtadi. Davom ettiriş mumkin.");
    }
    lastStatus.current = s;
  }, [version.data?.run_status, vid, qc]);

  const byClause = useMemo(() => {
    const m = new Map<string, Finding>();
    for (const f of findings.data ?? []) {
      const prev = m.get(f.clause_id);
      if (!prev || (f.unfair && !prev.unfair)) m.set(f.clause_id, f);
    }
    return m;
  }, [findings.data]);

  const collectionId = version.data?.document?.collection?.id;
  const collection = useQuery({
    queryKey: ["collection", collectionId],
    queryFn: () => api.collection(collectionId!),
    enabled: !!collectionId,
  });
  const desk = useMemo(
    () =>
      version.data?.document
        ? analysisGraph(version.data.document, findings.data ?? [], collection.data?.sources ?? [])
        : { nodes: [], edges: [], meta: new Map<string, CiteMeta>(), sourceIds: new Map<string, number>() },
    [version.data, findings.data, collection.data],
  );
  const findingOf = (nodeId: string) => (findings.data ?? []).find((f) => `clause-${f.id}` === nodeId);
  const patchFinding = (updated: Finding) => {
    qc.setQueryData<Finding[]>(["findings", vid], (old) => old?.map((f) => (f.id === updated.id ? updated : f)));
    qc.invalidateQueries({ queryKey: ["version", vid] });
    qc.invalidateQueries({ queryKey: ["documents"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  };
  const withBusy = async (nodeId: string, job: () => Promise<void>) => {
    setBusy((b) => new Set(b).add(nodeId));
    try {
      await job();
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
  const decideNode = (nodeId: string, decision: Decision) => {
    const f = findingOf(nodeId);
    if (!f) return;
    withBusy(nodeId, async () => {
      patchFinding(await api.review(f.id, decision, f.note));
      toast.success(decision === "confirmed" ? "Tasdiqlandi" : decision === "rejected" ? "Rad etildi" : "Qaror bekor qilindi");
    });
  };
  const setRefs = (findingId: number, refs: string[], message: string, undo?: string[]) =>
    withBusy(`clause-${findingId}`, async () => {
      patchFinding(await api.setLawRefs(findingId, refs));
      toast.success(message, undo ? { action: { label: "Qaytariş", onClick: () => setRefs(findingId, undo, "Ip qaytarildi") } } : undefined);
    });

  if (vid === null) {
    return (
      <>
        <h1 className="pb-6 text-[28px] font-semibold">Tahlil</h1>
        <PickDocument />
      </>
    );
  }
  if (version.isLoading) {
    return (
      <div className="flex items-center gap-2 text-ink-soft">
        <Spinner /> Yuklanmoqda
      </div>
    );
  }
  if (version.error || !version.data) return <ErrorNote error={version.error ?? "Versiya topilmadi"} />;

  const v = version.data;
  const doc = v.document!;
  const pickFinding = (f: Finding) => {
    setSelectedId(f.id);
    scrollToId(`clause-${f.clause_id}`);
  };
  const pickClause = (f: Finding) => {
    setSelectedId(f.id);
    scrollToId(`finding-${f.id}`, "nearest");
  };

  return (
    <>
      <PageHero
        motif="lens"
        kicker={
          <Link to={`/kompaniya/${encodeURIComponent(doc.company)}`} className="inline-flex items-center gap-1.5 hover:text-white">
            <Building2 className="size-3.5" aria-hidden /> {doc.company}: kompaniya grafi
          </Link>
        }
        title={doc.title}
        lead={
          doc.url ? (
            <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-[13.5px] text-white/70 hover:text-white">
              <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{doc.url}</span>
            </a>
          ) : undefined
        }
        actions={
          <>
            {versions.data && versions.data.length > 1 && (
              <Select value={v.id} onChange={(e) => navigate(`/tahlil/${e.target.value}`)} className="h-10 w-auto min-w-44" aria-label="Versiyani tanlaş">
                {versions.data.map((x, i) => (
                  <option key={x.id} value={x.id}>
                    {formatDate(x.fetched_at)}
                    {i === versions.data!.length - 1 ? " (oxirgi)" : ""}
                  </option>
                ))}
              </Select>
            )}
            <RunControl version={v} />
          </>
        }
      />
      <header className="mb-6 flex flex-col gap-4">
        {v.run_status === "partial" && v.run_info?.error && (
          <div className="rounded-[var(--radius-ctl)] border border-amber/25 bg-amber-50 px-4 py-2.5 text-[13.5px] text-amber">
            Tahlil toxtab qoldi: {v.run_info.error}. Davom ettirişda tekşirilgan bandlar qayta yuborilmaydi.
          </div>
        )}
        <Summary findings={findings.data ?? []} version={v} />
        <div role="tablist" aria-label="Körinişi" className="inline-flex w-fit rounded-full bg-sheet p-1 ring-1 ring-rule">
          {(
            [
              ["board", "Taxta", Network],
              ["reader", "Matn", FileText],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={clsx(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium transition-colors",
                view === key ? "grad-tile text-white shadow-sm" : "text-ink-soft hover:text-ink",
              )}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(380px,1fr)]">
        <div className="order-2 lg:order-1">
          {view === "board" ? (
            <Desk
              tone="cobalt"
              storageKey={`ziyrak.desk.v${v.id}`}
              rootId="doc"
              nodes={desk.nodes}
              edges={desk.edges}
              ringLabels={["Kolleksiya qonunlari", "Mos kelmagan bandlar"]}
              radii={[360, 740]}
              title={`${doc.company}: ${doc.title}`}
              className="h-[calc(100dvh-170px)] min-h-[600px] lg:sticky lg:top-[76px]"
              focusId={selectedId ? `clause-${selectedId}` : null}
              busy={busy}
              decisionOf={(id) => findingOf(id)?.decision ?? null}
              onDecide={decideNode}
              onSelectNode={(id) => {
                const f = id ? findingOf(id) : undefined;
                if (f) pickClause(f);
              }}
              onOpenNode={(id) => {
                const f = findingOf(id);
                if (f) {
                  setView("reader");
                  setSelectedId(f.id);
                  setTimeout(() => scrollToId(`clause-${f.clause_id}`), 80);
                } else if (id.startsWith("law-")) {
                  const sid = desk.sourceIds.get(id.slice(4));
                  if (sid) setSourceOpen(sid);
                }
              }}
              onCutEdge={(edge) => {
                const m = desk.meta.get(edge.id);
                const f = m && (findings.data ?? []).find((x) => x.id === m.findingId);
                if (!m || !f) return;
                const next = f.law_refs.filter((r) => r.split(":")[0] !== m.code);
                setRefs(f.id, next, "Ip uzildi: modda topilmadan olib taşlandi", f.law_refs);
              }}
              onConnectNodes={(a, b) => {
                const clauseId = [a, b].find((x) => x.startsWith("clause-"));
                const lawId = [a, b].find((x) => x.startsWith("law-"));
                const f = clauseId && findingOf(clauseId);
                const code = lawId?.slice(4);
                const sid = code ? desk.sourceIds.get(code) : undefined;
                // any other pair stays the inspector's own string on the board
                if (!f || !code || !sid) return false;
                const node = desk.nodes.find((n) => n.id === lawId);
                setPicker({
                  findingId: f.id,
                  sourceId: sid,
                  title: String((node?.data as { title?: string })?.title ?? code),
                  clause: f.clause.number ? `${f.clause.number}-band` : "Band",
                });
                return true;
              }}
            >
              {sourceOpen && <SourceOverlay sourceId={sourceOpen} onClose={() => setSourceOpen(null)} />}
            </Desk>
          ) : (
          <Reader
            clauses={clauses.data ?? []}
            byClause={byClause}
            selectedId={selectedId}
            onSelect={pickClause}
            loading={clauses.isLoading}
            running={running}
          />
          )}
        </div>
        <div className="order-1 lg:order-2">
          <FindingsPanel
            findings={findings.data ?? []}
            selectedId={selectedId}
            onSelect={pickFinding}
            versionId={v.id}
            status={v.run_status}
          />
        </div>
      </div>
      <ArticlePicker
        sourceId={picker?.sourceId ?? null}
        title={picker?.title ?? ""}
        clauseLabel={picker?.clause ?? ""}
        onClose={() => setPicker(null)}
        onPick={(articleId) => {
          const f = (findings.data ?? []).find((x) => x.id === picker?.findingId);
          setPicker(null);
          if (!f) return;
          if (f.law_refs.includes(articleId)) {
            toast.info("Bu modda allaqaçon bağlangan");
            return;
          }
          setRefs(f.id, [...f.law_refs, articleId], "Yangi ip tortildi: modda topilmaga qöşildi", f.law_refs);
        }}
      />
    </>
  );
}
