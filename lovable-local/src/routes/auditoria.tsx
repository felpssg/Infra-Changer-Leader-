import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChangeStatusBadge, MockTag, PageHeader } from "@/components/icl/status";
import { fmtDate, shortHash } from "@/lib/icl/format";
import { useIcl } from "@/lib/icl/store";

export const Route = createFileRoute("/auditoria")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Auditoria — Infrastructure Change Ledger" },
      { name: "description", content: "Auditoria da aplicação e auditoria blockchain, separadas de forma explícita." },
      { property: "og:title", content: "Auditoria — ICL" },
      { property: "og:description", content: "Ações dos usuários e evidências registradas na Cardano." },
    ],
  }),
  component: AuditPage,
});

const OUTCOME = { ok: "success", error: "destructive", warning: "warning", pending: "warning" } as const;

function AuditPage() {
  const { audit, records } = useIcl();
  const app = [...audit].sort((a, b) => b.at.localeCompare(a.at));
  const chain = [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Rastreabilidade"
        title="Auditoria"
        description="A auditoria da aplicação mostra ações feitas no sistema. A auditoria blockchain mostra apenas registros com transação — e marca os de exemplo como mock."
      />
      <Tabs defaultValue="app">
        <TabsList>
          <TabsTrigger value="app">Aplicação ({app.length})</TabsTrigger>
          <TabsTrigger value="chain">Blockchain ({chain.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="app" className="panel mt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow><TableHead>ID</TableHead><TableHead>Evento</TableHead><TableHead>Referência</TableHead><TableHead>Responsável</TableHead><TableHead>Data</TableHead><TableHead>Estado</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {app.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-mono text-xs">{a.id}</TableCell>
                  <TableCell><span className="flex items-center gap-2 text-sm">{a.description}{a.isMock && <MockTag />}</span></TableCell>
                  <TableCell className="font-mono text-xs">{a.ref ?? "—"}</TableCell>
                  <TableCell className="text-sm">{a.actor}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{fmtDate(a.at)}</TableCell>
                  <TableCell><Badge variant={OUTCOME[a.outcome]}>{a.outcome}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
        <TabsContent value="chain" className="panel mt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Registro</TableHead><TableHead>Mudança</TableHead><TableHead>Versão</TableHead><TableHead>Transação</TableHead><TableHead>SHA-256</TableHead><TableHead>Estado</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {chain.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><Link to="/registros/$recordId" params={{ recordId: r.id }} className="font-mono text-xs text-primary hover:underline">{r.id}</Link></TableCell>
                  <TableCell className="font-mono text-xs">{r.changeId}</TableCell>
                  <TableCell className="font-mono text-xs">{r.metadata.version}</TableCell>
                  <TableCell className="font-mono text-xs">{r.txHash ? shortHash(r.txHash) : <span className="text-warning">não submetida</span>}</TableCell>
                  <TableCell className="font-mono text-xs">{shortHash(r.metadata.sha256)}</TableCell>
                  <TableCell><span className="flex items-center gap-1.5"><ChangeStatusBadge status={r.status} />{r.isMock && <MockTag />}</span></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}
