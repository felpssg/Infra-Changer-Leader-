import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HashText, IntegrityBadge, PageHeader, Panel } from "@/components/icl/status";
import { fmtDate } from "@/lib/icl/format";
import { useIcl } from "@/lib/icl/store";

export const Route = createFileRoute("/infraestrutura/")({
  head: () => ({
    meta: [
      { title: "Topologias — ICL" },
      { name: "description", content: "Histórico local de topologias selecionado pela carteira." },
    ],
  }),
  component: TopologiesPage,
});

function TopologiesPage() {
  const { environments, versions } = useIcl();
  const environment = environments[0];
  const history = [...versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Organização da carteira"
        title="Topologias"
        description="Versões e hashes guardados no navegador conectado."
        actions={
          environment ? (
            <Button asChild>
              <Link to="/mudancas/nova">
                <Upload />
                Enviar nova versão
              </Link>
            </Button>
          ) : undefined
        }
      />
      {!environment ? (
        <Panel title="Seu histórico começa aqui">
          <p className="text-sm text-muted-foreground">
            Esta carteira ainda não tem topologias. Envie um Draw.io ou JSON para criar a V1 e
            calcular o hash.
          </p>
          <Button className="mt-4" asChild>
            <Link to="/mudancas/nova">
              <Upload />
              Enviar V1
            </Link>
          </Button>
        </Panel>
      ) : (
        <Panel title={environment.name} actions={<IntegrityBadge state={environment.integrity} />}>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Versões</p>
              <p className="mt-1 font-mono text-lg">{history.length}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Carteira</p>
              <p className="mt-1 truncate font-mono text-xs" title={environment.owner}>
                {environment.owner}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Primeira versão
              </p>
              <p className="mt-1 text-xs">{fmtDate(environment.createdAt)}</p>
            </div>
          </div>
          <div className="divide-y border-y">
            {history.map((version) => (
              <Link
                key={version.id}
                to="/infraestrutura/$envId"
                params={{ envId: environment.id }}
                className="grid gap-2 py-3 text-sm hover:bg-surface sm:grid-cols-[1fr_auto_auto] sm:items-center"
              >
                <span>
                  <strong className="font-mono">{version.version}</strong>
                  <span className="ml-2 text-muted-foreground">{version.fileName}</span>
                  <span className="ml-2 text-[11px] text-success">SHA-256</span>
                </span>
                <HashText hash={version.hash} short />
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {fmtDate(version.createdAt)}
                  <ArrowRight className="size-3" />
                </span>
              </Link>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
