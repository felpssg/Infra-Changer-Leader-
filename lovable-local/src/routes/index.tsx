import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FileStack, GitCommitHorizontal, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { HashText, PageHeader } from "@/components/icl/status";
import { fmtDate } from "@/lib/icl/format";
import { useIcl } from "@/lib/icl/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Infrastructure Change Ledger" },
      {
        name: "description",
        content: "Histórico local de topologias, hashes SHA-256 e comparação de versões.",
      },
      { property: "og:title", content: "Dashboard — Infrastructure Change Ledger" },
      {
        property: "og:description",
        content: "Topologias organizadas por carteira e comparadas por versão.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { versions, environments } = useIcl();
  const recent = [...versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="ICTL · Console de infraestrutura"
        title="Dashboard"
        description="Espaço de trabalho da carteira conectada · hashes e comparação de topologias"
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/comparacao">
                <FileStack />
                Comparar versões
              </Link>
            </Button>
            <Button asChild>
              <Link to="/mudancas/nova">
                <Upload />
                Importar topologia
              </Link>
            </Button>
          </>
        }
      />

      <section aria-label="Fluxo de topologia" className="border-b pb-5">
        <ol className="grid gap-4 md:grid-cols-2">
          <li className="flex min-w-0 items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center border border-primary/40 bg-primary/10 font-mono text-xs text-primary">
              01
            </span>
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-semibold">1. Enviar topologia</p>
              <p className="text-xs text-muted-foreground">
                Envie o arquivo Draw.io, confira a taxa na Lace e registre o hash na Cardano Preview.
              </p>
              <Button variant="outline" size="sm" asChild>
                <Link to="/mudancas/nova">
                  <Upload />
                  Enviar V1
                </Link>
              </Button>
            </div>
          </li>
          <li className="flex min-w-0 items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center border font-mono text-xs text-muted-foreground">
              02
            </span>
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-semibold">2. Comparar e revisar</p>
              <p className="text-xs text-muted-foreground">
                Envie o arquivo atualizado para comparar o hash e as mudanças em equipamentos,
                conexões e posições.
              </p>
              <Button variant="outline" size="sm" asChild>
                <Link to="/comparacao">
                  <ArrowRight />
                  Comparar versões
                </Link>
              </Button>
            </div>
          </li>
        </ol>
      </section>

      <section className="space-y-3" aria-label="Versões locais recentes">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <GitCommitHorizontal className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Histórico da carteira</h2>
            <Badge variant="muted">Hash local · prova pública na Cardano Preview</Badge>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/infraestrutura">
              Topologias
              <ArrowRight />
            </Link>
          </Button>
        </div>
        {recent.length === 0 ? (
          <p className="border-y py-6 text-sm text-muted-foreground">
            Nenhuma versão enviada ainda. Envie uma topologia para iniciar o histórico desta
            carteira.
          </p>
        ) : (
          <div className="overflow-x-auto border-y">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Topologia / arquivo</TableHead>
                  <TableHead>Versão</TableHead>
                  <TableHead>SHA-256</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Origem / status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((v) => {
                  return (
                    <TableRow key={v.id}>
                      <TableCell>
                        <Link
                          to="/infraestrutura/$envId"
                          params={{ envId: v.environmentId }}
                          className="text-sm text-primary hover:underline"
                        >
                          {environments.find((e) => e.id === v.environmentId)?.name ??
                            v.environmentId}
                        </Link>
                        <p
                          className="max-w-64 truncate text-xs text-muted-foreground"
                          title={v.fileName}
                        >
                          {v.fileName}
                        </p>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{v.version}</TableCell>
                      <TableCell>
                        <HashText hash={v.hash} short />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {fmtDate(v.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={v.publication === "confirmed" ? "success" : v.publication === "submitted" ? "primary" : "warning"}>
                          {v.publication === "confirmed" ? "Confirmada em bloco" : v.publication === "submitted" ? "Enviada · aguardando bloco" : "Ainda não publicada"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
      <footer className="border-t pt-4 text-xs text-muted-foreground">
        O arquivo continua neste navegador. Hash, identificador da versão e vínculo com a anterior são
        registrados publicamente na Cardano Preview após aprovação da transação na carteira.
      </footer>
    </div>
  );
}
