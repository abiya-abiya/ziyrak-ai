import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarClock, GitCompareArrows, RefreshCw, TextCursorInput, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import type { Edge, Node } from "@xyflow/react";
import { Board } from "../components/board/Board";
import { ProgressRing } from "../components/fx";
import { PageHero } from "../components/PageHero";
import { Button, EmptyState, ErrorNote, Field, Input, Select, Spinner, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { wordDiff } from "../lib/worddiff";
import { OP_LABEL } from "../lib/labels";
import { useSelection } from "../lib/selection";
import type { DiffItem, DocumentRow, Version } from "../lib/types";

/* ------------------------------------------------------------ notice banner */

function NoticeBanner({ to }: { to: Version }) {
  const { ok, days } = to.notice;
  if (ok === null) {
    return (
      <div className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-rule bg-sheet px-5 py-4">
        <CalendarClock className="mt-0.5 size-5 shrink-0 text-slate" aria-hidden />
        <div className="text-[14.5px]">
          <p className="font-semibold">Kuçga kiriş sanasi körsatilmagan</p>
          <p className="mt-0.5 text-ink-soft">
            15 kunlik qoidani tekşiriş uçun yangi versiyaning kuçga kiriş sanasini kiriting. Ustun mavqedagi platforma şartlar
            özgarişini kamida 15 kun oldin eʼlon qilişi şart.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div
      className={clsx(
        "flex items-start gap-4 rounded-[var(--radius-panel)] border px-5 py-4",
        ok ? "border-turquoise/25 bg-turquoise-50" : "border-carmine/25 bg-carmine-50",
      )}
      role={ok ? undefined : "alert"}
    >
      <ProgressRing
        value={Math.max(0, days ?? 0)}
        max={15}
        size={76}
        stroke={8}
        tone={ok ? "turquoise" : "carmine"}
        className={clsx("shrink-0", ok ? "text-turquoise" : "text-carmine")}
      >
        <span className="text-center leading-none">
          <span className="block text-[24px] font-semibold">{days}</span>
          <span className="text-[11px] font-medium">kun</span>
        </span>
      </ProgressRing>
      <div className="text-[14.5px]">
        <p className={clsx("font-semibold", ok ? "text-turquoise" : "text-carmine")}>
          {ok ? "15 kunlik ogohlantiriş muddati bajarilgan" : "15 kunlik ogohlantiriş muddati buzilgan"}
        </p>
        <p className="mt-0.5 text-ink-soft">
          Yangi tahrir {formatDate(to.fetched_at)} da aniqlangan, {formatDate(to.effective_date)} dan kuçga kiradi.
          {!ok && " Ustun mavqedagi platforma uçun bu qoidabuzarlik belgisi: inspektor tekşirişi kerak."}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ diff rows */

function WordDiff({ oldText, newText }: { oldText: string; newText: string }) {
  const parts = useMemo(() => wordDiff(oldText, newText), [oldText, newText]);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <p className="doc-text text-[15px]">
        {parts
          .filter((p) => !p.added)
          .map((p, i) => (
            <span key={i} className={clsx(p.removed && "rounded-[3px] bg-carmine-50 text-carmine line-through decoration-carmine/50")}>
              {p.value}
            </span>
          ))}
      </p>
      <p className="doc-text text-[15px]">
        {parts
          .filter((p) => !p.removed)
          .map((p, i) => (
            <span key={i} className={clsx(p.added && "rounded-[3px] bg-turquoise-50 font-medium text-turquoise")}>
              {p.value}
            </span>
          ))}
      </p>
    </div>
  );
}

function DiffRow({ item }: { item: DiffItem }) {
  const tone =
    item.op === "changed" ? "bg-amber-bar" : item.op === "added" ? "bg-turquoise" : "bg-carmine";
  return (
    <li className="relative px-6 py-4 pl-9">
      <span className={clsx("absolute bottom-4 left-4 top-4 w-[3px] rounded-full", tone)} aria-hidden />
      <p className="mb-2 text-[12.5px] font-semibold text-ink-soft">{OP_LABEL[item.op]}</p>
      {item.op === "changed" ? (
        <WordDiff oldText={item.old} newText={item.new} />
      ) : item.op === "added" ? (
        <p className="doc-text text-[15px] text-turquoise">{item.new}</p>
      ) : (
        <p className="doc-text text-[15px] text-carmine line-through decoration-carmine/50">{item.old}</p>
      )}
    </li>
  );
}

/* ------------------------------------------------------------ add version */

function AddVersion({ doc, onAdded }: { doc: DocumentRow; onAdded: (vid: number) => void }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const add = useMutation({
    mutationFn: ({ text, date }: { text: string; date: string | null }) => api.addVersion(doc.id, text, date),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["versions", doc.id] });
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast[r.created ? "success" : "info"](r.created ? "Yangi versiya saqlandi" : "Matn özgarmagan, versiya yaratilmadi");
      setOpen(false);
      if (r.created) onAdded(r.version_id);
    },
  });
  const refresh = useMutation({
    mutationFn: () => api.refresh(doc.id),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["versions", doc.id] });
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast[r.created ? "success" : "info"](r.created ? "Saytda yangi tahrir topildi" : "Saytdagi matn özgarmagan");
      if (r.created) onAdded(r.version_id);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Yuklab bölmadi"),
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    add.mutate({ text: String(fd.get("text") ?? ""), date: (fd.get("effective_date") as string) || null });
  }
  return (
    <div className="flex flex-wrap gap-2">
      {doc.url && (
        <Button icon={<RefreshCw className="size-4" aria-hidden />} loading={refresh.isPending} onClick={() => refresh.mutate()}>
          Saytdan tekşiriş
        </Button>
      )}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <Button icon={<TextCursorInput className="size-4" aria-hidden />}>Yangi tahrir qöşiş</Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/35 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed inset-x-0 top-[6vh] z-50 mx-auto max-h-[88vh] w-[min(720px,calc(100vw-32px))] overflow-y-auto rounded-[var(--radius-panel)] bg-sheet p-7 shadow-[var(--shadow-overlay)] data-[state=open]:animate-[pop_180ms_ease-out]">
            <form onSubmit={submit} className="flex flex-col gap-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Dialog.Title className="text-[20px] font-semibold">Yangi tahrir qöşiş</Dialog.Title>
                  <Dialog.Description className="mt-1 text-[14px] text-ink-soft">
                    {doc.company} hujjatining yangi matnini joylang. Oldingi versiya bilan farqi körsatiladi.
                  </Dialog.Description>
                </div>
                <Dialog.Close asChild>
                  <button type="button" className="rounded-md p-1.5 text-ink-faint hover:bg-ink/5 hover:text-ink" aria-label="Yopiş">
                    <X className="size-5" />
                  </button>
                </Dialog.Close>
              </div>
              <Field label="Hujjat matni" htmlFor="text">
                <Textarea id="text" name="text" required className="min-h-64 font-serif text-[14.5px]" />
              </Field>
              <Field label="Kuçga kiriş sanasi" htmlFor="eff" hint="Yangi tahrir qaysi kundan amal qiladi. 15 kunlik qoida şu sana böyiça tekşiriladi.">
                <Input id="eff" name="effective_date" type="date" className="w-56" />
              </Field>
              <ErrorNote error={add.error} />
              <div className="flex justify-end gap-2 border-t border-rule pt-5">
                <Dialog.Close asChild>
                  <Button type="button" variant="ghost">
                    Bekor qiliş
                  </Button>
                </Dialog.Close>
                <Button type="submit" variant="primary" loading={add.isPending}>
                  Saqlaş
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

/* ------------------------------------------------------------ page */

function buildChain(list: Version[], pair: [number, number] | null): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = list.map((v, i) => ({
    id: `ed-${v.id}`,
    type: "edition",
    position: { x: i * 330, y: i % 2 ? 30 : -30 },
    data: {
      date: formatDate(v.fetched_at),
      effective: v.effective_date ? formatDate(v.effective_date) : null,
      findings: v.findings.unfair,
      first: i === 0,
      active: !!pair?.includes(v.id),
    },
  }));
  const edges: Edge[] = list.slice(1).map((v, i) => {
    const bad = v.notice.ok === false;
    return {
      id: `ec-${v.id}`,
      source: `ed-${list[i].id}`,
      target: `ed-${v.id}`,
      type: "string",
      data: {
        tone: bad ? "violation" : v.notice.ok ? "turquoise" : "support",
        active: !!pair?.includes(v.id),
        label: v.notice.days === null ? "sana körsatilmagan" : `${v.notice.days} kun oldin eʼlon`,
      },
    };
  });
  return { nodes, edges };
}

export function ChangesPage() {
  const { docId: param } = useParams();
  const navigate = useNavigate();
  const { docId: selectedDoc, select } = useSelection();
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.documents });
  const docId = param ? Number(param) : null;
  const doc = docs.data?.find((d) => d.id === docId) ?? null;
  const versions = useQuery({ queryKey: ["versions", docId], queryFn: () => api.versions(docId!), enabled: docId !== null });
  const [pair, setPair] = useState<[number, number] | null>(null);

  useEffect(() => {
    if (!docId && selectedDoc) navigate(`/ozgarishlar/${selectedDoc}`, { replace: true });
  }, [docId, selectedDoc, navigate]);

  useEffect(() => {
    const list = versions.data;
    if (list && list.length >= 2) setPair([list[list.length - 2].id, list[list.length - 1].id]);
    else setPair(null);
  }, [versions.data]);

  const diff = useQuery({
    queryKey: ["diff", docId, pair],
    queryFn: () => api.diff(docId!, pair![0], pair![1]),
    enabled: docId !== null && pair !== null && pair[0] !== pair[1],
  });

  const header = (
    <PageHero
      motif="timeline"
      title="Özgarişlar"
      lead="Har bir tahrir zanjirdagi tugun. Ip ustida: yangi şartlar kuçga kirişidan neça kun oldin eʼlon qilingani. Qizil ip 15 kunlik qoida buzilganini bildiradi."
      actions={
        docs.data?.length ? (
          <Select
            value={docId ?? ""}
            onChange={(e) => {
              const id = Number(e.target.value);
              const d = docs.data?.find((x) => x.id === id);
              select(id, d?.latest_version?.id ?? null);
              navigate(`/ozgarishlar/${id}`);
            }}
            className="w-[24rem] max-w-full"
            aria-label="Hujjatni tanlaş"
          >
            <option value="" disabled>
              Hujjatni tanlang
            </option>
            {docs.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.company}: {d.title}
              </option>
            ))}
          </Select>
        ) : undefined
      }
    />
  );

  if (!docId || !doc) {
    return (
      <>
        {header}
        <div className="rounded-[var(--radius-panel)] border border-rule bg-sheet">
          <EmptyState icon={<GitCompareArrows className="size-7" />} title="Hujjatni tanlang">
            Yuqoridagi röyxatdan hujjatni tanlang. Bir neçta tahriri bor hujjatlar uçun farq körsatiladi.
          </EmptyState>
        </div>
      </>
    );
  }

  const list = versions.data ?? [];
  const chain = buildChain(list, pair);
  return (
    <>
      {header}
      {list.length > 0 && (
        <Board
          tone="dawn"
          nodes={chain.nodes}
          edges={chain.edges}
          minimap={false}
          className="mb-6 h-[250px]"
          onNodeClick={(_, n) => {
            const idx = list.findIndex((v) => `ed-${v.id}` === n.id);
            if (idx > 0) setPair([list[idx - 1].id, list[idx].id]);
          }}
        />
      )}
      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-4">
          <div className="rounded-[var(--radius-panel)] border border-rule bg-sheet p-5">
            <h2 className="text-[15px] font-semibold">Tahrirlar tarixi</h2>
            {versions.isLoading ? (
              <Spinner className="mt-4" />
            ) : (
              <ol className="relative mt-4 flex flex-col gap-4 border-l-2 border-rule pl-5">
                {list.map((v, i) => {
                  const inPair = pair?.includes(v.id);
                  return (
                    <li key={v.id} className="relative">
                      <span
                        className={clsx(
                          "absolute -left-[27px] top-1 size-3 rounded-full border-2",
                          inPair ? "border-cobalt bg-cobalt" : "border-rule-strong bg-sheet",
                        )}
                        aria-hidden
                      />
                      <p className="text-[14px] font-medium tnum">{formatDate(v.fetched_at)}</p>
                      <p className="text-[12.5px] text-ink-faint">
                        {i === 0 ? "Birinçi tahrir" : `${i + 1}-tahrir`}
                        {v.effective_date && `, kuçga kiriş ${formatDate(v.effective_date)}`}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          <AddVersion doc={doc} onAdded={() => undefined} />
        </aside>

        <section className="flex min-w-0 flex-col gap-5">
          {list.length < 2 ? (
            <div className="rounded-[var(--radius-panel)] border border-rule bg-sheet">
              <EmptyState icon={<GitCompareArrows className="size-7" />} title="Soliştiriş uçun ikkinçi tahrir kerak">
                Hujjatning bitta tahriri saqlangan. Sayt matnini qayta tekşiring yoki yangi tahrir matnini qöşing: tizim farqlarni
                band darajasida körsatadi.
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 text-[14px]">
                <Select
                  value={pair?.[0] ?? ""}
                  onChange={(e) => setPair([Number(e.target.value), pair![1]])}
                  className="w-48"
                  aria-label="Eski tahrir"
                >
                  {list.map((v) => (
                    <option key={v.id} value={v.id}>
                      {formatDate(v.fetched_at)}
                    </option>
                  ))}
                </Select>
                <span className="text-ink-faint">bilan</span>
                <Select
                  value={pair?.[1] ?? ""}
                  onChange={(e) => setPair([pair![0], Number(e.target.value)])}
                  className="w-48"
                  aria-label="Yangi tahrir"
                >
                  {list.map((v) => (
                    <option key={v.id} value={v.id}>
                      {formatDate(v.fetched_at)}
                    </option>
                  ))}
                </Select>
                <span className="text-ink-faint">soliştirilmoqda</span>
              </div>

              {diff.data && <NoticeBanner to={diff.data.to} />}
              <ErrorNote error={diff.error} />

              <div className="overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sheet">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule px-6 py-3.5 text-[13.5px] text-ink-soft">
                  {diff.isLoading ? (
                    <Spinner />
                  ) : (
                    (["changed", "added", "removed"] as const).map((op) => (
                      <span key={op}>
                        {OP_LABEL[op]} <span className="font-semibold text-ink tnum">{diff.data?.summary[op] ?? 0}</span>
                      </span>
                    ))
                  )}
                  <span className="ml-auto hidden text-ink-faint md:inline">Çapda eski matn, öngda yangi matn</span>
                </div>
                {diff.data && diff.data.items.length === 0 ? (
                  <p className="px-6 py-8 text-[14.5px] text-ink-soft">Bu ikki tahrir matni bir xil.</p>
                ) : (
                  <ul className="divide-y divide-rule">
                    {(diff.data?.items ?? []).map((item, i) => (
                      <DiffRow key={i} item={item} />
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
