import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { FilePlus2, Globe, Upload } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { AddDocumentDialog } from "../components/AddDocumentDialog";
import { Button, EmptyState, ErrorNote, PageHeader, Spinner } from "../components/ui";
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
          <span className="text-[16px] font-semibold">{d.company}</span>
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

export function DocumentsPage() {
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.documents, refetchInterval: 8000 });
  const add = (
    <AddDocumentDialog
      trigger={
        <Button variant="primary" icon={<FilePlus2 className="size-4" aria-hidden />}>
          Hujjat qöşiş
        </Button>
      }
    />
  );
  return (
    <>
      <PageHeader
        title="Hujjatlar"
        lead="Kuzatuvdagi ofertalar, sotuvçi şartnomalari va maxfiylik siyosatlari. Hujjatni oçib, bandlarini qonun bilan soliştiring."
        actions={add}
      />
      <section className="overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sheet">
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
        ) : (
          <ul className="divide-y divide-rule">
            {docs.data.map((d) => (
              <Row key={d.id} d={d} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
