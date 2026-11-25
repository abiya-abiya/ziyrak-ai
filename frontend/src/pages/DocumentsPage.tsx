import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import type { Edge, Node } from "@xyflow/react";
import { FilePlus2, Globe, List, Network, Search, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AddDocumentDialog } from "../components/AddDocumentDialog";
import { Board } from "../components/board/Board";
import { radialLayout } from "../components/board/layout";
import { PageHero } from "../components/PageHero";
import { EmptyState, ErrorNote, Input, Spinner } from "../components/ui";
import { KpiRow } from "../components/widgets";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { RUN_LABEL } from "../lib/labels";
import { useSelection } from "../lib/selection";
import type { DocumentRow, Version } from "../lib/types";

function FindingsMeter({ v }: { v: Version | null }) {
  if (!v || v.run_status === "none") return <span className="text-[13.5px] text-ink-faint">Hali tahlil qilinmagan</span>;
  const { unfair, high } = v.findings;
  if (unfair === 0) {
    return <span className="text-[13.5px] text-turquoise">Adolatsiz band topilmadi</span>;
  }
  const other = unfair - high;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex h-1.5 w-40 overflow-hidden rounded-full bg-porcelain" aria-hidden>
        <span className="bg-carmine" style={{ flexGrow: high }} />
        <span className="bg-amber-bar" style={{ flexGrow: other }} />
        <span style={{ flexGrow: Math.max(0, 12 - unfair) }} />
      </div>
      <span className="text-[13.5px] text-ink-soft tnum">
        {unfair} adolatsiz band{high > 0 && <>, şundan <span className="font-semibold text-carmine">{high} yuqori</span></>}
      </span>
    </div>
  );
}

function StatusDot({ v }: { v: Version | null }) {
  const status = v?.run_status ?? "none";
  const tone =
    status === "done" ? "bg-turquoise" : status === "running" ? "bg-cobalt animate-pulse" : status === "partial" ? "bg-amber-bar" : "bg-rule-strong";
  return (
    <span className="inline-flex items-center gap-2 text-[13.5px] text-ink-soft">
      <span className={clsx("size-2 rounded-full", tone)} aria-hidden />
      {RUN_LABEL[status]}
    </span>
  );
}

function Row({ d }: { d: DocumentRow }) {
  const navigate = useNavigate();
  const { select } = useSelection();
  const v = d.latest_version;
  const open = () => {
    if (!v) return;
    select(d.id, v.id);
    navigate(`/tahlil/${v.id}`);
  };
  return (
    <li
      className="group grid cursor-pointer grid-cols-1 items-center gap-x-6 gap-y-3 px-6 py-5 transition-colors hover:bg-cobalt-50/40 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]"
      onClick={open}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/kompaniya/${encodeURIComponent(d.company)}`}
            onClick={(e) => e.stopPropagation()}
            className="text-[16px] font-semibold decoration-cobalt/40 underline-offset-4 hover:text-cobalt hover:underline"
            title="Kompaniya grafi"
          >
            {d.company}
          </Link>
          {d.synthetic && (
            <span className="rounded-full border border-amber/30 bg-amber-50 px-2 py-px text-[12px] font-medium text-amber">
              Sintetik namuna
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-[14.5px] text-ink-soft">{d.title}</div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-faint">
          <span className="rounded-[4px] bg-porcelain px-1.5 py-px text-ink-soft">{d.profile_title}</span>
          {d.url ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Globe className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{new URL(d.url).hostname}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Upload className="size-3.5" aria-hidden />
              Fayldan yuklangan
            </span>
          )}
        </div>
      </div>
      <div className="text-[13.5px] text-ink-soft">
        <div className="tnum">{d.n_versions} versiya</div>
        <div className="text-ink-faint">oxirgisi {formatDate(v?.fetched_at)}</div>
      </div>
      <div className="flex flex-col gap-2">
        <FindingsMeter v={v} />
        <StatusDot v={v} />
      </div>
      <div className="flex justify-start md:justify-end">
        <Link
          to={v ? `/tahlil/${v.id}` : "#"}
          onClick={(e) => {
            e.stopPropagation();
            if (v) select(d.id, v.id);
          }}
          className="inline-flex h-9 items-center rounded-[var(--radius-ctl)] border border-rule-strong bg-sheet px-3.5 text-[14px] font-medium text-ink transition-colors group-hover:border-cobalt group-hover:text-cobalt"
        >
          Tahlilni oçiş
        </Link>
      </div>
    </li>
  );
}

function buildMap(docs: DocumentRow[]): { nodes: Node[]; edges: Edge[] } {
  const groups = new Map<string, { id: number | null; name: string; docs: DocumentRow[] }>();
  for (const d of docs) {
    const key = String(d.collection?.id ?? "none");
    if (!groups.has(key)) groups.set(key, { id: d.collection?.id ?? null, name: d.collection?.name ?? "Kolleksiyasiz", docs: [] });
    groups.get(key)!.docs.push(d);
  }
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  [...groups.values()].forEach((g, gi) => {
    const cx = gi * 820;
    const hubId = `hub-${g.id ?? "none"}`;
    const unfair = g.docs.reduce((n, d) => n + (d.latest_version?.findings.unfair ?? 0), 0);
    nodes.push({
      id: hubId,
      type: "hub",
      position: { x: cx - 95, y: -95 },
      data: { name: g.name, caption: [`${g.docs.length} hujjat`, `${unfair} adolatsiz band`] },
    });
    const ids = g.docs.map((d) => `doc-${d.id}`);
    const pos = radialLayout({ x: cx, y: 0 }, ids, 300);
    g.docs.forEach((d) => {
      const id = `doc-${d.id}`;
      const v = d.latest_version;
      nodes.push({
        id,
        type: "doc",
        position: { x: pos[id].x - 125, y: pos[id].y - 55 },
        data: {
          company: d.company,
          title: d.title,
          subtitle: d.profile_title,
          unfair: v?.findings.unfair ?? 0,
          high: v?.findings.high ?? 0,
          synthetic: d.synthetic,
        },
      });
      edges.push({
        id: `e-${id}`,
        source: hubId,
        target: id,
        type: "floating",
        data: { tone: (v?.findings.unfair ?? 0) > 0 ? "violation" : "turquoise" },
      });
    });
  });
  return { nodes, edges };
}

export function DocumentsPage() {
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.documents, refetchInterval: 8000 });
  const [query, setQuery] = useState("");
  const [profile, setProfile] = useState<string>("all");
  const [view, setView] = useState<"map" | "list">("map");
  const navigate = useNavigate();
  const { select } = useSelection();
  const profiles = useMemo(() => {
    const seen = new Map<string, string>();
    for (const d of docs.data ?? []) seen.set(d.profile, d.profile_title);
    return [...seen.entries()];
  }, [docs.data]);
  const q = query.trim().toLowerCase();
  const filtered = (docs.data ?? []).filter(
    (d) =>
      (profile === "all" || d.profile === profile) &&
      (!q || d.company.toLowerCase().includes(q) || d.title.toLowerCase().includes(q)),
  );
  const add = (
    <AddDocumentDialog
      trigger={
        <button className="btn-shine inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-saffron to-saffron-deep px-5 text-[14px] font-semibold text-night">
          <FilePlus2 className="size-4" aria-hidden /> Hujjat qöşiş
        </button>
      }
    />
  );
  const map = useMemo(() => buildMap(filtered), [filtered]);
  return (
    <>
      <PageHero
        motif="papers"
        title="Hujjatlar"
        lead="Kuzatuvdagi ofertalar, sotuvçi şartnomalari va maxfiylik siyosatlari. Har bir hujjat öz kolleksiyasi atrofida turadi: kartani bosib, tahlilni oçing."
        actions={add}
      />
      <KpiRow />
      {!!docs.data?.length && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Kompaniya yoki hujjat nomi"
              className="pl-9"
              aria-label="Hujjatlarni qidiriş"
            />
          </div>
          <div role="tablist" aria-label="Körinişi" className="inline-flex rounded-full bg-sheet p-1 ring-1 ring-rule">
            {(
              [
                ["map", "Xarita", Network],
                ["list", "Röyxat", List],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={clsx(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium transition-colors",
                  view === key ? "grad-tile text-white" : "text-ink-soft hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hujjat turi">
            {[["all", "Hammasi"] as [string, string], ...profiles].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setProfile(key)}
                aria-pressed={profile === key}
                className={clsx(
                  "inline-flex h-9 items-center rounded-full px-3.5 text-[13.5px] font-medium transition-colors",
                  profile === key ? "bg-ink text-white" : "bg-sheet text-ink-soft ring-1 ring-rule hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {view === "map" && !!filtered.length && (
        <Board
          tone="teal"
          nodes={map.nodes}
          edges={map.edges}
          className="h-[620px]"
          onNodeClick={(_, n) => {
            if (n.type === "doc") {
              const d = filtered.find((x) => `doc-${x.id}` === n.id);
              if (d?.latest_version) {
                select(d.id, d.latest_version.id);
                navigate(`/tahlil/${d.latest_version.id}`);
              }
            }
            if (n.type === "hub" && !n.id.endsWith("none")) navigate(`/kolleksiyalar/${n.id.slice(4)}`);
          }}
        >
          <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-full bg-night/80 px-3 py-1.5 text-[12.5px] text-white/80 ring-1 ring-white/15 backdrop-blur">
            Markazda kolleksiya, atrofida u bilan tekşirilgan hujjatlar. Qizil ip: adolatsiz band topilgan.
          </div>
        </Board>
      )}
      <section className={clsx("overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sheet", view === "map" && !!filtered.length && "hidden")}>
        {docs.isLoading ? (
          <div className="flex items-center gap-2 p-6 text-ink-soft">
            <Spinner /> Yuklanmoqda
          </div>
        ) : docs.error ? (
          <div className="p-6">
            <ErrorNote error={docs.error} />
          </div>
        ) : !docs.data?.length ? (
          <EmptyState
            icon={<FilePlus2 className="size-7" />}
            title="Hali hujjat yöq"
            action={add}
          >
            Birinçi ofertani qöşing: sayt havolasini kiriting yoki PDF, DOCX faylni yuklang. Tizim uni bandlarga ajratib, har birini qonun moddalari bilan soliştiradi.
          </EmptyState>
        ) : filtered.length === 0 ? (
          <p className="px-6 py-10 text-[14.5px] text-ink-soft">Qidiruv böyiça hujjat topilmadi. Boşqa söz yoki hujjat turini tanlang.</p>
        ) : (
          <ul className="divide-y divide-rule">
            {filtered.map((d) => (
              <Row key={d.id} d={d} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
