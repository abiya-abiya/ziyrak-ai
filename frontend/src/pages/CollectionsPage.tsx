import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Edge, Node } from "@xyflow/react";
import clsx from "clsx";
import { ExternalLink, Library, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Board } from "../components/board/Board";
import { radialLayout } from "../components/board/layout";
import { KIND_LABEL } from "../components/board/nodes";
import { CollectionDialog, SourceDialog } from "../components/LibraryDialogs";
import { PageHero } from "../components/PageHero";
import { Button, EmptyState, ErrorNote, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { useSelection } from "../lib/selection";
import type { Collection, LegalSource } from "../lib/types";

function buildGraph(c: Collection): { nodes: Node[]; edges: Edge[] } {
  const hubId = `hub-${c.id}`;
  const nodes: Node[] = [
    {
      id: hubId,
      type: "hub",
      position: { x: -95, y: -95 },
      data: { name: c.name, nSources: c.n_sources, nArticles: c.n_articles, nDocuments: c.n_documents },
    },
  ];
  const edges: Edge[] = [];
  const srcIds = c.sources.map((s) => `src-${s.id}`);
  const srcPos = radialLayout({ x: 0, y: 0 }, srcIds, 360, srcIds.length > 1 ? { from: 205, to: 335 } : { from: 270, to: 270 });
  c.sources.forEach((s) => {
    const id = `src-${s.id}`;
    nodes.push({
      id,
      type: "source",
      position: { x: srcPos[id].x - 230, y: srcPos[id].y - 40 },
      data: { title: s.title, kind: s.kind, nArticles: s.n_articles, code: s.code },
    });
    edges.push({ id: `e-${id}`, source: id, target: hubId, type: "floating", data: { tone: "support" } });
  });
  const docs = c.documents ?? [];
  const docIds = docs.map((d) => `doc-${d.id}`);
  const docPos = radialLayout({ x: 0, y: 0 }, docIds, 380, docIds.length > 1 ? { from: 30, to: 150 } : { from: 90, to: 90 });
  docs.forEach((d) => {
    const id = `doc-${d.id}`;
    nodes.push({
      id,
      type: "doc",
      position: { x: docPos[id].x, y: docPos[id].y - 55 },
      data: {
        company: d.company,
        title: d.title,
        subtitle: d.profile_title,
        unfair: d.latest_version?.findings.unfair ?? 0,
        high: d.latest_version?.findings.high ?? 0,
        synthetic: d.synthetic,
      },
    });
    edges.push({ id: `e-${id}`, source: hubId, target: id, type: "floating", data: { tone: "turquoise" } });
  });
  if (!docs.length) {
    nodes.push({ id: "note-empty", type: "note", position: { x: 220, y: -18 }, data: { text: "Bu kolleksiya bilan hali hujjat tekşirilmagan" } });
  }
  return { nodes, edges };
}

function SourcePanel({
  source,
  collection,
  onClose,
}: {
  source: LegalSource;
  collection: Collection;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["source", source.id], queryFn: () => api.source(source.id) });
  const detach = useMutation({
    mutationFn: () => api.updateCollection(collection.id, { source_ids: collection.sources.filter((s) => s.id !== source.id).map((s) => s.id) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["collections"] });
      qc.invalidateQueries({ queryKey: ["collection", collection.id] });
      toast.success("Manba kolleksiyadan çiqarildi");
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteSource(source.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["collections"] });
      qc.invalidateQueries({ queryKey: ["collection", collection.id] });
      qc.invalidateQueries({ queryKey: ["sources"] });
      toast.success("Manba öçirildi");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Öçirib bölmadi"),
  });
  return (
    <aside className="absolute inset-y-3 right-3 z-10 flex w-[360px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-[14px] bg-sheet shadow-[var(--shadow-overlay)]">
      <div className="tile-stripe h-1" aria-hidden />
      <div className="flex items-start justify-between gap-3 p-5 pb-3">
        <div>
          <p className="text-[12px] font-medium text-cobalt">{KIND_LABEL[source.kind]}</p>
          <h3 className="mt-0.5 text-[16px] font-semibold leading-snug">{source.title}</h3>
          {source.act && source.act !== source.title && <p className="mt-1 text-[12.5px] text-ink-faint">{source.act}</p>}
        </div>
        <button onClick={onClose} className="rounded-md p-1 text-ink-faint hover:bg-ink/5 hover:text-ink" aria-label="Yopiş">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2 px-5 pb-3">
        <Button size="sm" variant="outline" loading={detach.isPending} onClick={() => detach.mutate()}>
          Kolleksiyadan çiqariş
        </Button>
        {source.kind !== "builtin" && (
          <Button size="sm" variant="danger" icon={<Trash2 className="size-4" aria-hidden />} loading={remove.isPending} onClick={() => remove.mutate()}>
            Öçiriş
          </Button>
        )}
        {source.url && (
          <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 px-2 text-[13px] font-medium text-cobalt hover:underline">
            Manba <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto border-t border-rule px-5 py-3">
        {detail.isLoading ? (
          <Spinner />
        ) : (
          <ol className="flex flex-col gap-3">
            {detail.data?.articles?.map((a) => (
              <li key={a.id}>
                <p className="text-[13px] font-semibold">
                  {a.article}-modda. <span className="font-normal">{a.title}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 font-serif text-[12.5px] leading-snug text-ink-soft">{a.excerpt}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}

export function CollectionsPage() {
  const { collectionId } = useParams();
  const navigate = useNavigate();
  const { select } = useSelection();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["collections"], queryFn: api.collections });
  const activeId = collectionId ? Number(collectionId) : list.data?.[0]?.id;
  const detail = useQuery({ queryKey: ["collection", activeId], queryFn: () => api.collection(activeId!), enabled: !!activeId });
  const [editing, setEditing] = useState<Collection | null | undefined>(undefined);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [openSource, setOpenSource] = useState<LegalSource | null>(null);
  const graph = useMemo(() => (detail.data ? buildGraph(detail.data) : { nodes: [], edges: [] }), [detail.data]);

  const attach = useMutation({
    mutationFn: ({ c, s }: { c: Collection; s: LegalSource }) => api.updateCollection(c.id, { source_ids: [...c.sources.map((x) => x.id), s.id] }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["collections"] });
      qc.invalidateQueries({ queryKey: ["collection", c.id] });
      toast.success(`Manba «${c.name}» kolleksiyasiga qöşildi`);
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteCollection(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["collections"] });
      toast.success("Kolleksiya öçirildi");
      navigate("/kolleksiyalar");
    },
  });

  return (
    <>
      <PageHero
        motif="constellation"
        title="Kolleksiyalar"
        lead="Har bir hujjat faqat öz kolleksiyasidagi qonunlar bilan tekşiriladi. Kolleksiyani bir marta yiğing va keyingi hujjatlarda tayyorini tanlang."
        actions={
          <>
            <button
              onClick={() => setSourceOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 px-4 text-[14px] font-medium text-white transition-colors hover:bg-white/10"
            >
              <Plus className="size-4" aria-hidden /> Huquqiy manba
            </button>
            <button
              onClick={() => setEditing(null)}
              className="btn-shine inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-saffron to-saffron-deep px-5 text-[14px] font-semibold text-night"
            >
              <Library className="size-4" aria-hidden /> Yangi kolleksiya
            </button>
          </>
        }
      />
      {list.error && <ErrorNote error={list.error} />}
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-2.5">
          {list.isLoading && <Spinner />}
          {list.data?.map((c) => {
            const on = c.id === activeId;
            return (
              <button
                key={c.id}
                onClick={() => navigate(`/kolleksiyalar/${c.id}`)}
                className={clsx(
                  "group relative overflow-hidden rounded-[12px] border p-4 text-left transition-[border,box-shadow,transform] duration-200 hover:-translate-y-0.5",
                  on ? "grad-border border-transparent bg-sheet shadow-[0_18px_40px_-26px_rgb(31_63_143/0.6)]" : "border-rule bg-sheet/70 hover:bg-sheet",
                )}
              >
                {on && <span className="grad-tile absolute inset-y-0 left-0 w-1" aria-hidden />}
                <p className="text-[15px] font-semibold leading-snug">{c.name}</p>
                {c.description && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-ink-soft">{c.description}</p>}
                <p className="mt-2 text-[12.5px] text-ink-faint">
                  {c.n_sources} manba, {c.n_articles} modda, {c.n_documents} hujjat
                </p>
              </button>
            );
          })}
        </aside>

        <section className="min-w-0">
          {detail.isLoading || !detail.data ? (
            <div className="board grid h-[640px] place-items-center rounded-[var(--radius-panel)] text-white/70">
              {list.data?.length === 0 ? (
                <EmptyState title="Kolleksiya yöq" className="text-white">
                  Yangi kolleksiya yarating.
                </EmptyState>
              ) : (
                <Spinner className="text-white/70" />
              )}
            </div>
          ) : (
            <Board
              tone="cobalt"
              nodes={graph.nodes}
              edges={graph.edges}
              className="h-[640px]"
              onNodeClick={(_, n) => {
                if (n.type === "source") setOpenSource(detail.data!.sources.find((s) => `src-${s.id}` === n.id) ?? null);
                if (n.type === "doc") {
                  const d = detail.data!.documents?.find((x) => `doc-${x.id}` === n.id);
                  if (d?.latest_version) {
                    select(d.id, d.latest_version.id);
                    navigate(`/tahlil/${d.latest_version.id}`);
                  }
                }
                if (n.type === "hub") setEditing(detail.data!);
              }}
            >
              <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-night/80 px-3 py-1.5 text-[13px] text-white/80 ring-1 ring-white/15 backdrop-blur">
                  Qonunni bosing: moddalari oçiladi. Hujjatni bosing: tahlili oçiladi.
                </span>
                <Button size="sm" variant="outline" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(detail.data!)}>
                  Tahrirlaş
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={<Trash2 className="size-4" aria-hidden />}
                  loading={remove.isPending}
                  onClick={() => remove.mutate(detail.data!.id)}
                >
                  Öçiriş
                </Button>
              </div>
              {openSource && <SourcePanel source={openSource} collection={detail.data} onClose={() => setOpenSource(null)} />}
            </Board>
          )}
        </section>
      </div>

      <CollectionDialog
        open={editing !== undefined}
        onOpenChange={(v) => !v && setEditing(undefined)}
        collection={editing}
        onSaved={(c) => navigate(`/kolleksiyalar/${c.id}`)}
      />
      <SourceDialog
        open={sourceOpen}
        onOpenChange={setSourceOpen}
        onCreated={(s) => detail.data && attach.mutate({ c: detail.data, s })}
      />
    </>
  );
}
