import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Desk } from "../components/desk/Desk";
import { companyGraph } from "../components/desk/graphs";
import { PageHero } from "../components/PageHero";
import { ErrorNote, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { useSelection } from "../lib/selection";
import type { Decision, Finding } from "../lib/types";

export function CompanyPage() {
  const { name = "" } = useParams();
  const company = decodeURIComponent(name);
  const navigate = useNavigate();
  const { select } = useSelection();
  const qc = useQueryClient();
  const graph = useQuery({ queryKey: ["company", company], queryFn: () => api.company(company) });
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const desk = useMemo(() => (graph.data ? companyGraph(graph.data.company, graph.data.documents) : null), [graph.data]);
  const findings = useMemo(() => graph.data?.documents.flatMap((d) => d.findings) ?? [], [graph.data]);
  const findingOf = (nodeId: string): Finding | undefined => findings.find((f) => `clause-${f.id}` === nodeId);

  const run = async (nodeId: string, job: () => Promise<unknown>, ok: string) => {
    setBusy((b) => new Set(b).add(nodeId));
    try {
      await job();
      await qc.invalidateQueries({ queryKey: ["company", company] });
      qc.invalidateQueries({ queryKey: ["stats"] });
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

  const totals = graph.data?.documents.reduce(
    (acc, d) => {
      const unfair = d.findings.filter((f) => f.unfair);
      acc.unfair += unfair.length;
      acc.confirmed += unfair.filter((f) => f.decision === "confirmed").length;
      acc.rejected += unfair.filter((f) => f.decision === "rejected").length;
      return acc;
    },
    { unfair: 0, confirmed: 0, rejected: 0 },
  );

  return (
    <>
      <PageHero
        motif="constellation"
        kicker="Kompaniya grafi"
        title={company}
        lead={
          totals
            ? `${graph.data!.documents.length} hujjat, ${totals.unfair} adolatsiz band: ${totals.confirmed} tasdiqlangan, ${totals.rejected} rad etilgan. Ildiz kompaniya, undan hujjatlar, keyin ular zid kelgan qonunlar va bandlar.`
            : undefined
        }
      />
      {graph.error && <ErrorNote error={graph.error} />}
      {graph.isLoading || !desk ? (
        <div className="desk-canvas grid h-[640px] place-items-center rounded-[var(--radius-panel)]">
          <Spinner className="text-white/70" />
        </div>
      ) : (
        <Desk
          storageKey={`ziyrak.desk.company.${company}`}
          rootId="company"
          nodes={desk.nodes}
          edges={desk.edges}
          ringLabels={["Hujjatlar", "Qonunlar", "Mos kelmagan bandlar"]}
          radii={[330, 660, 1000]}
          defaultCollapsed={desk.busyLaws}
          title={company}
          className="h-[calc(100dvh-150px)] min-h-[620px]"
          busy={busy}
          decisionOf={(id) => findingOf(id)?.decision ?? null}
          onDecide={(id, decision: Decision) => {
            const f = findingOf(id);
            if (f)
              run(id, () => api.review(f.id, decision, f.note), decision === "confirmed" ? "Tasdiqlandi" : decision === "rejected" ? "Rad etildi" : "Qaror bekor qilindi");
          }}
          onCutEdge={(edge) => {
            const m = desk.meta.get(edge.id);
            const f = m && findings.find((x) => x.id === m.findingId);
            if (!m || !f) return;
            run(`clause-${f.id}`, () => api.setLawRefs(f.id, f.law_refs.filter((r) => r.split(":")[0] !== m.code)), "Ip uzildi: modda topilmadan olib taşlandi");
          }}
          onConnectNodes={() => toast.info("Yangi modda ipini hujjat tahlili sahifasida torting. Bu yerda izoh bilan bağlaş mumkin.")}
          onOpenNode={(id) => {
            const doc = graph.data?.documents.find((d) => `doc-${d.id}` === id);
            const f = findingOf(id);
            const target = doc ?? graph.data?.documents.find((d) => d.findings.some((x) => x.id === f?.id));
            if (target?.version_id) {
              select(target.id, target.version_id);
              navigate(`/tahlil/${target.version_id}`);
            }
          }}
        />
      )}
    </>
  );
}
