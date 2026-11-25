import { useQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { PageHero } from "../components/PageHero";
import { Button, EmptyState, ErrorNote, PageHeader, Spinner } from "../components/ui";
import { api, urls } from "../lib/api";
import { formatDate, sortFindings } from "../lib/format";
import { SEVERITY_LABEL } from "../lib/labels";
import type { Finding } from "../lib/types";

/** Mirrors ziyrak/directive.py: confirmed findings, or all open unfair ones as a draft. */
function select(findings: Finding[]): { rows: Finding[]; draft: boolean } {
  const confirmed = findings.filter((f) => f.unfair && f.decision === "confirmed");
  if (confirmed.length) return { rows: sortFindings(confirmed), draft: false };
  return { rows: sortFindings(findings.filter((f) => f.unfair && f.decision !== "rejected")), draft: true };
}

export function DirectivePage() {
  const { versionId: param } = useParams();
  const vid = param ? Number(param) : null;
  const version = useQuery({ queryKey: ["version", vid], queryFn: () => api.version(vid!), enabled: vid !== null });
  const findings = useQuery({ queryKey: ["findings", vid], queryFn: () => api.findings(vid!), enabled: vid !== null });

  if (vid === null) {
    return (
      <>
        <PageHeader title="Körsatma" />
        <div className="rounded-[var(--radius-panel)] border border-rule bg-sheet">
          <EmptyState icon={<FileText className="size-7" />} title="Avval hujjatni tahlil qiling">
            Körsatma loyihasi tahlil qilingan versiya böyiça tuziladi.{" "}
            <Link to="/tahlil" className="font-medium text-cobalt underline underline-offset-2">
              Tahlil bölimiga öting
            </Link>
            .
          </EmptyState>
        </div>
      </>
    );
  }
  if (version.isLoading || findings.isLoading) {
    return (
      <div className="flex items-center gap-2 text-ink-soft">
        <Spinner /> Yuklanmoqda
      </div>
    );
  }
  if (!version.data) return <ErrorNote error={version.error ?? "Versiya topilmadi"} />;

  const v = version.data;
  const doc = v.document!;
  const { rows, draft } = select(findings.data ?? []);
  const confirmedCount = (findings.data ?? []).filter((f) => f.unfair && f.decision === "confirmed").length;

  return (
    <>
      <PageHero
        motif="seal"
        title="Körsatma"
        lead={
          draft
            ? "Hali birorta topilma tasdiqlanmagan, şuning uçun loyihaga barça oçiq topilmalar kiritildi. Tahlil bölimida topilmalarni tasdiqlang yoki rad eting."
            : `Körsatmaga ${confirmedCount} ta tasdiqlangan topilma kiritildi. Rad etilgan va körib çiqilmagan topilmalar kirmaydi.`
        }
        actions={
          <a href={urls.directive(v.id)} download>
            <Button variant="primary" icon={<Download className="size-4" aria-hidden />}>
              DOCX yuklab oliş
            </Button>
          </a>
        }
      />

      <article className="relative mx-auto max-w-[860px] overflow-hidden rounded-[4px] border border-rule bg-sheet px-8 py-12 shadow-[0_24px_60px_-28px_rgb(22_33_59/0.35)] sm:px-16">
        {draft && (
          <div
            aria-hidden
            className="pointer-events-none absolute right-10 top-10 rotate-[8deg] rounded-[8px] border-[3px] border-carmine/70 px-4 py-1.5 text-[20px] font-bold tracking-[0.04em] text-carmine/70"
            style={{ mixBlendMode: "multiply" }}
          >
            Loyiha
          </div>
        )}
        <div className="font-serif text-ink">
          <p className="text-center text-[13px] leading-snug text-ink-soft">
            Özbekiston Respublikasi Raqobatni rivojlantiriş va isteʼmolçilar huquqlarini himoya qiliş qömitasi
          </p>
          <h2 className="mt-6 text-center text-[26px] font-semibold">Körsatma (loyiha)</h2>
          <p className="mt-2 flex justify-end gap-8 text-[14px] text-ink-soft">
            <span>Sana: {formatDate(new Date().toISOString())}</span>
            <span>Raqam: ____</span>
          </p>

          <h3 className="mt-8 font-sans text-[15px] font-semibold">1. Tekşirilgan hujjat</h3>
          <dl className="mt-2 grid grid-cols-[150px_1fr] gap-x-4 gap-y-1 text-[15px]">
            <dt className="text-ink-soft">Kompaniya</dt>
            <dd>{doc.company}</dd>
            <dt className="text-ink-soft">Hujjat</dt>
            <dd>{doc.title}</dd>
            <dt className="text-ink-soft">Manba</dt>
            <dd className="break-all">{doc.url ?? "inspektor tomonidan yuklangan fayl"}</dd>
            <dt className="text-ink-soft">Versiya sanasi</dt>
            <dd>{formatDate(v.fetched_at)}</dd>
          </dl>

          <h3 className="mt-8 font-sans text-[15px] font-semibold">2. Aniqlangan qoidabuzarliklar</h3>
          {rows.length === 0 ? (
            <p className="mt-2 text-[15px]">Qoidabuzarlik aniqlanmadi.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13.5px] leading-snug">
                <thead>
                  <tr className="bg-cobalt font-sans text-white">
                    {["№", "Band", "Toifa", "Qonun moddasi", "Asos"].map((h) => (
                      <th key={h} className="border border-cobalt px-2.5 py-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f, i) => (
                    <tr key={f.id} className="align-top">
                      <td className="border border-rule-strong px-2.5 py-2 tnum">{i + 1}</td>
                      <td className="border border-rule-strong px-2.5 py-2">«{f.quote}»</td>
                      <td className="border border-rule-strong px-2.5 py-2">
                        {f.category_label}
                        {f.severity && <span className="block text-ink-soft">jiddiylik: {SEVERITY_LABEL[f.severity].toLowerCase()}</span>}
                      </td>
                      <td className="border border-rule-strong px-2.5 py-2">
                        {f.laws.map((l) => (
                          <span key={l.id} className="block">
                            {l.label}
                          </span>
                        ))}
                      </td>
                      <td className="border border-rule-strong px-2.5 py-2">{f.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 className="mt-8 font-sans text-[15px] font-semibold">3. Talab</h3>
          <p className="mt-2 text-[15px]">Körsatilgan bandlarni 30 kun içida qonunçilikka muvofiqlaştiriş.</p>
          <p className="mt-1 text-[15px] text-ink-soft">
            Asos: «Raqobat töğrisida»gi Qonunning 39-moddasi (vakolatli davlat organining körsatmasini ijro etiş).
          </p>
          <p className="mt-10 flex flex-wrap gap-x-10 gap-y-2 text-[15px]">
            <span>Inspektor: ______________________</span>
            <span>Imzo: __________</span>
          </p>
          <p className="mt-6 text-[12.5px] italic text-cobalt">
            Ziyrak AI tomonidan tayyorlangan loyiha. Yakuniy qaror inspektor tomonidan qabul qilinadi.
          </p>
        </div>
      </article>
    </>
  );
}
