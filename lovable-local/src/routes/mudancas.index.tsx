import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChangeStatusBadge, MockTag, PageHeader } from "@/components/icl/status";
import { CHANGE_STATUS_LABEL, fmtDate } from "@/lib/icl/format";
import { useIcl } from "@/lib/icl/store";
import type { ChangeStatus } from "@/lib/icl/types";

export const Route = createFileRoute("/mudancas/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Mudanças — Infrastructure Change Ledger" },
      { name: "description", content: "Histórico de mudanças de infraestrutura, versões e transações Cardano relacionadas." },
      { property: "og:title", content: "Mudanças — ICL" },
      { property: "og:description", content: "Registro versionado de cada alteração na infraestrutura." },
    ],
  }),
  component: ChangesPage,
});

const STATUSES: ChangeStatus[] = ["local", "draft", "ready", "awaiting_signature", "submitted", "confirmed"];

function ChangesPage() {
  const { changes, environments, versions, records } = useIcl();
  const [env, setEnv] = useState("all");
  const [status, setStatus] = useState("all");
  const [owner, setOwner] = useState("all");
  const [ver, setVer] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const owners = [...new Set(changes.map((c) => c.owner))];
  const vName = (id: string | null) => versions.find((v) => v.id === id)?.version ?? "—";

  const rows = useMemo(
    () =>
      changes
        .filter((c) => env === "all" || c.environmentId === env)
        .filter((c) => status === "all" || c.status === status)
        .filter((c) => owner === "all" || c.owner === owner)
        .filter((c) => !ver || vName(c.newVersionId).includes(ver) || vName(c.previousVersionId).includes(ver))
        .filter((c) => !from || c.createdAt.slice(0, 10) >= from)
        .filter((c) => !to || c.createdAt.slice(0, 10) <= to)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [changes, versions, env, status, owner, ver, from, to],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Versionamento"
        title="Mudanças"
        description="Cada alteração relevante gera um registro próprio. O estado da transação é independente da integridade do arquivo."
        actions={<Button asChild><Link to="/mudancas/nova"><Plus /> Nova mudança</Link></Button>}
      />

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Select value={env} onValueChange={setEnv}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os ambientes</SelectItem>
            {environments.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os estados</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{CHANGE_STATUS_LABEL[s]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={owner} onValueChange={setOwner}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os responsáveis</SelectItem>
            {owners.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input placeholder="Versão (ex.: v2)" className="font-mono" value={ver} onChange={(e) => setVer(e.target.value)} />
        <Input type="date" aria-label="De" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="Até" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>Título</TableHead>
              <TableHead>Ambiente</TableHead>
              <TableHead>Responsável</TableHead>
              <TableHead>Versões</TableHead>
              <TableHead>Data</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Transação Cardano</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">Nenhuma mudança encontrada.</TableCell></TableRow>
            )}
            {rows.map((c) => {
              const rec = records.find((r) => r.id === c.recordId);
              return (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link to="/mudancas/$changeId" params={{ changeId: c.id }} className="font-mono text-xs text-primary hover:underline">{c.id}</Link>
                  </TableCell>
                  <TableCell className="max-w-64">
                    <p className="truncate font-medium">{c.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.description}</p>
                  </TableCell>
                  <TableCell className="text-sm">{environments.find((e) => e.id === c.environmentId)?.name}</TableCell>
                  <TableCell className="text-sm">{c.owner}</TableCell>
                  <TableCell className="font-mono text-xs">{vName(c.previousVersionId)} → {vName(c.newVersionId)}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{fmtDate(c.createdAt)}</TableCell>
                  <TableCell><ChangeStatusBadge status={c.status} /></TableCell>
                  <TableCell>
                    {rec?.txHash ? (
                      <Link to="/registros/$recordId" params={{ recordId: rec.id }} className="flex items-center gap-2 font-mono text-xs hover:text-primary">
                        {rec.txHash.slice(0, 10)}…{rec.isMock && <MockTag />}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
