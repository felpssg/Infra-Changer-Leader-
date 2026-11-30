import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, Check, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChangeStatusBadge, Field, HashText, MockTag, PageHeader, Panel } from "@/components/icl/status";
import { CHANGE_STATUS_LABEL, fmtDate } from "@/lib/icl/format";
import { explorerUrl } from "@/lib/icl/hash";
import { useIcl } from "@/lib/icl/store";
import type { ChangeStatus } from "@/lib/icl/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/registros/$recordId")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: `${params.recordId} — Registro blockchain — ICL` },
      { name: "description", content: "Metadados publicados, transação e estado do registro na Cardano Preview." },
      { property: "og:title", content: `${params.recordId} — Registro blockchain` },
      { property: "og:description", content: "Evidência criptográfica de uma versão de infraestrutura." },
    ],
  }),
  component: RecordDetail,
});

const STEPS: ChangeStatus[] = ["draft", "ready", "awaiting_signature", "submitted", "confirmed"];

function RecordDetail() {
  const { recordId } = Route.useParams();
  const { records, changes, versions, environments } = useIcl();
  const record = records.find((r) => r.id === recordId);
  if (!record) {
    return <div className="panel p-10 text-center text-muted-foreground">Registro não encontrado.</div>;
  }
  const change = changes.find((c) => c.id === record.changeId);
  const version = versions.find((v) => v.id === record.versionId);
  const env = environments.find((e) => e.id === version?.environmentId);
  const stepIdx = STEPS.indexOf(record.status);
  const metadataJson = JSON.stringify({ [record.metadataLabel]: record.metadata }, null, 2);

  return (
    <div className="space-y-6">
      {change && (
        <Link to="/mudancas/$changeId" params={{ changeId: change.id }} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
          <ArrowLeft className="size-3.5" /> {change.id}
        </Link>
      )}
      <PageHeader
        eyebrow="Registro blockchain · Cardano Preview"
        title={record.id}
        description={change?.title}
        actions={<>{record.isMock && <MockTag label="Demonstração" />}<ChangeStatusBadge status={record.status} /></>}
      />

      {record.isMock && (
        <div className="flex gap-3 rounded-md border border-dashed border-mock/60 bg-mock/10 p-4 text-sm text-mock">
          <AlertTriangle className="size-5 shrink-0" />
          <p>
            Registro demonstrativo. O identificador de transação abaixo <strong>não existe</strong> na Cardano Preview e não
            pode ser consultado no Explorer. Ele serve apenas para ilustrar o fluxo de verificação.
          </p>
        </div>
      )}

      <Panel title="Estado da transação">
        <ol className="grid gap-2 sm:grid-cols-5">
          {STEPS.map((s, i) => (
            <li
              key={s}
              className={cn(
                "flex items-center gap-2 rounded-md border px-3 py-2 text-xs",
                i < stepIdx && "border-success/40 text-success",
                i === stepIdx && "border-primary bg-primary/10 text-primary",
                i > stepIdx && "text-muted-foreground",
              )}
            >
              <span className="grid size-5 place-items-center rounded-full border border-current font-mono text-[10px]">
                {i < stepIdx ? <Check className="size-3" /> : i + 1}
              </span>
              {CHANGE_STATUS_LABEL[s]}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[11px] text-muted-foreground">O estado da transação não indica a integridade de um arquivo — use a página Verificação.</p>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Transação">
          <dl className="space-y-3">
            <Field label="Rede"><span className="font-mono">Cardano Preview (testnet)</span></Field>
            <Field label="ID da transação">
              {record.txHash ? <HashText hash={record.txHash} /> : <span className="text-xs text-warning">Ainda não submetida — requer assinatura da carteira.</span>}
            </Field>
            <Field label="Criado em">{fmtDate(record.createdAt)}</Field>
            <Field label="Confirmado em">{record.confirmedAt ? fmtDate(record.confirmedAt) : "—"}</Field>
            <Field label="Ambiente">{env?.name ?? "—"}</Field>
            <Field label="Versão"><span className="font-mono">{version?.version}</span></Field>
          </dl>
          <div className="mt-4">
            {record.txHash && !record.isMock ? (
              <Button variant="outline" asChild>
                <a href={explorerUrl(record.txHash)} target="_blank" rel="noreferrer">Abrir no Cardano Explorer <ExternalLink /></a>
              </Button>
            ) : (
              <Button variant="outline" disabled>Explorer indisponível</Button>
            )}
          </div>
        </Panel>
        <Panel title={`Metadados (label ${record.metadataLabel})`}>
          <pre className="overflow-x-auto rounded-md border bg-surface p-3 font-mono text-xs leading-relaxed text-foreground/90">{metadataJson}</pre>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Somente dados não confidenciais são publicados. O arquivo completo nunca vai para a blockchain. O hash comprova a
            correspondência do conteúdo, não que a configuração foi coletada corretamente do equipamento.
          </p>
        </Panel>
      </div>
    </div>
  );
}
