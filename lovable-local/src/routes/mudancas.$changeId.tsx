import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Download, ExternalLink, FileJson, Link2 } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { DiffReport } from "@/components/icl/diff-report";
import {
  ChangeStatusBadge,
  Field,
  HashText,
  MockTag,
  PageHeader,
  Panel,
} from "@/components/icl/status";
import { CHANGE_TYPE_LABEL, fmtDate } from "@/lib/icl/format";
import { explorerUrl } from "@/lib/icl/hash";
import { useIcl } from "@/lib/icl/store";
import { diffTopologies, topologyForVersion } from "@/lib/icl/topology";

export const Route = createFileRoute("/mudancas/$changeId")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: `${params.changeId} — Mudança — ICL` },
      {
        name: "description",
        content:
          "Detalhes da mudança: arquivos, hashes, comparação de versões e transação Cardano.",
      },
      { property: "og:title", content: `${params.changeId} — ICL` },
      {
        property: "og:description",
        content: "Detalhes e evidências de uma mudança de infraestrutura.",
      },
    ],
  }),
  component: ChangeDetail,
});

function ChangeDetail() {
  const { changeId } = Route.useParams();
  const { changes, versions, environments, records } = useIcl();
  const change = changes.find((c) => c.id === changeId);
  const prev = versions.find((v) => v.id === change?.previousVersionId);
  const next = versions.find((v) => v.id === change?.newVersionId);
  const env = environments.find((e) => e.id === change?.environmentId);
  const record = records.find((r) => r.id === change?.recordId);

  const diff = useMemo(() => {
    if (!prev || !next) return null;
    const a = topologyForVersion(prev);
    const b = topologyForVersion(next);
    return a.ok && b.ok ? diffTopologies(a.doc, b.doc) : null;
  }, [prev, next]);

  if (!change) {
    return (
      <div className="panel p-10 text-center text-muted-foreground">
        Mudança não encontrada.{" "}
        <Link to="/mudancas" className="text-primary">
          Voltar
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/mudancas"
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-3.5" /> Mudanças
      </Link>
      <PageHeader
        eyebrow={change.id}
        title={change.title}
        description={change.description}
        actions={
          <>
            <ChangeStatusBadge status={change.status} />
          </>
        }
      />

      <dl className="panel grid grid-cols-2 gap-4 p-4 md:grid-cols-5">
        <Field label="Ambiente">
          {env ? (
            <Link
              to="/infraestrutura/$envId"
              params={{ envId: env.id }}
              className="text-primary hover:underline"
            >
              {env.name}
            </Link>
          ) : (
            "—"
          )}
        </Field>
        <Field label="Tipo">{CHANGE_TYPE_LABEL[change.type]}</Field>
        <Field label="Responsável">{change.owner}</Field>
        <Field label="Criação">{fmtDate(change.createdAt)}</Field>
        <Field label="Versões">
          <span className="font-mono">
            {prev?.version ?? "—"} → {next?.version}
          </span>
        </Field>
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Arquivos e hashes" icon={<FileJson />}>
          <div className="space-y-4">
            <dl className="space-y-2 rounded-md border bg-surface p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Versão anterior · {prev?.version ?? "—"}
              </p>
              <Field label="Arquivo">
                <span className="font-mono text-xs">{prev?.fileName ?? "—"}</span>
              </Field>
              <Field label="SHA-256">
                <HashText hash={prev?.hash} />
              </Field>
            </dl>
            <dl className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Nova versão · {next?.version}
              </p>
              <Field label="Arquivo">
                <span className="font-mono text-xs">{next?.fileName}</span>
              </Field>
              <Field label="SHA-256">
                <HashText hash={next?.hash} />
              </Field>
              {next && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    const parsed = topologyForVersion(next);
                    if (!parsed.ok) return;
                    const baseName = next.fileName.replace(/\.[^.]+$/, "") || "topologia";
                    const blob = new Blob([`${JSON.stringify(parsed.doc, null, 2)}\n`], {
                      type: "application/json",
                    });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `${baseName}.json`;
                    link.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Download />
                  Baixar JSON normalizado
                </Button>
              )}
            </dl>
            {change.technicalNotes && (
              <Field label="Descrição técnica">
                <p className="whitespace-pre-line text-sm text-muted-foreground">
                  {change.technicalNotes}
                </p>
              </Field>
            )}
          </div>
        </Panel>

        <Panel title="Publicação na blockchain · opcional" icon={<Link2 />}>
          {!record ? (
            <p className="text-sm text-muted-foreground">
              Esta versão e seu SHA-256 estão guardados no navegador desta carteira. O fluxo atual
              não assina mensagens nem publica transações na blockchain.
            </p>
          ) : (
            <dl className="space-y-3">
              <Field label="Registro">
                <span className="flex items-center gap-2">
                  <Link
                    to="/registros/$recordId"
                    params={{ recordId: record.id }}
                    className="font-mono text-primary hover:underline"
                  >
                    {record.id}
                  </Link>
                  {record.isMock && <MockTag />}
                  <ChangeStatusBadge status={record.status} />
                </span>
              </Field>
              <Field label="ID da transação">
                {record.txHash ? (
                  <HashText hash={record.txHash} />
                ) : (
                  <span className="text-xs text-warning">Sem transação confirmada.</span>
                )}
              </Field>
              <Field label="Cardano Explorer">
                {record.txHash && !record.isMock ? (
                  <a
                    href={explorerUrl(record.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    Abrir no Cardanoscan <ExternalLink className="size-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {record.isMock
                      ? "Indisponível: transação de exemplo (mock)."
                      : "Disponível após confirmação."}
                  </span>
                )}
              </Field>
            </dl>
          )}
        </Panel>
      </div>

      <Panel title="Comparação das versões">
        {diff ? (
          <DiffReport diff={diff} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Primeira versão do ambiente — sem versão anterior para comparar.
          </p>
        )}
        {prev && next && env && (
          <Button variant="link" asChild className="mt-2 px-0">
            <Link to="/comparacao" search={{ env: env.id, from: prev.id, to: next.id }}>
              Ver comparação gráfica →
            </Link>
          </Button>
        )}
      </Panel>
    </div>
  );
}
