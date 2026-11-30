import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Download, FileJson, GitCommitHorizontal, Link2, Network, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeviceIcon } from "@/components/icl/device-icon";
import {
  ChangeStatusBadge,
  Field,
  HashText,
  IntegrityBadge,
  MockTag,
  PageHeader,
  Panel,
} from "@/components/icl/status";
import { TopologyView } from "@/components/icl/topology-view";
import type { NodeMark } from "@/components/icl/topology-canvas";
import { CHANGE_TYPE_LABEL, fmtDate } from "@/lib/icl/format";
import { useIcl } from "@/lib/icl/store";
import { DEVICE_LABEL, diffTopologies, linkKey, topologyForVersion } from "@/lib/icl/topology";
import type { TopologyNode, TopologyVersion } from "@/lib/icl/types";

export const Route = createFileRoute("/infraestrutura/$envId")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Detalhes do ambiente — ICL" },
      { name: "description", content: "Topologia atual, histórico de versões, mudanças e evidências blockchain do ambiente." },
      { property: "og:title", content: "Detalhes do ambiente — ICL" },
      { property: "og:description", content: "Topologia, versões e evidências de integridade." },
    ],
  }),
  component: EnvDetail,
});

function downloadFile(version: TopologyVersion) {
  const topology = topologyForVersion(version);
  if (!topology.ok) return;
  const baseName = version.fileName.replace(/\.[^.]+$/, "") || "topologia";
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(topology.doc, null, 2)}\n`], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function EnvDetail() {
  const { envId } = Route.useParams();
  const { environments, versions, changes, records } = useIcl();
  const env = environments.find((e) => e.id === envId);
  const envVersions = useMemo(
    () => versions.filter((v) => v.environmentId === envId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [versions, envId],
  );
  const [versionId, setVersionId] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(true);
  const [selected, setSelected] = useState<TopologyNode | null>(null);

  const current = envVersions.find((v) => v.id === versionId) ?? envVersions.at(-1);
  const prev = current ? envVersions.find((v) => v.id === current.previousVersionId) : undefined;
  const parsed = current ? topologyForVersion(current) : null;
  const prevParsed = prev ? topologyForVersion(prev) : null;

  const diffView = useMemo(() => {
    if (!showDiff || !parsed?.ok || !prevParsed?.ok) return {};
    const d = diffTopologies(prevParsed.doc, parsed.doc);
    const marks: Record<string, NodeMark> = {};
    d.addedNodes.forEach((n) => (marks[n.id] = "added"));
    d.modifiedNodes.forEach((m) => (marks[m.after.id] = "modified"));
    const linkMarks: Record<string, "added"> = {};
    d.addedLinks.forEach((l) => (linkMarks[linkKey(l)] = "added"));
    return { marks, linkMarks, diff: d };
  }, [showDiff, parsed, prevParsed]);

  if (!env) {
    return (
      <div className="panel p-10 text-center">
        <p className="text-muted-foreground">Ambiente não encontrado.</p>
        <Button variant="link" asChild><Link to="/infraestrutura">Voltar</Link></Button>
      </div>
    );
  }

  const envChanges = changes.filter((c) => c.environmentId === envId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const envRecords = records.filter((r) => envChanges.some((c) => c.id === r.changeId));
  const relatedChanges = (nodeId: string) =>
    envChanges.filter((c) => {
      const v = versions.find((x) => x.id === c.newVersionId);
      const topology = v ? topologyForVersion(v) : null;
      return topology?.ok && topology.doc.nodes.some((n) => n.id === nodeId);
    });
  const introducedIn = (nodeId: string) =>
    envVersions.find((v) => {
      const p = topologyForVersion(v);
      return p.ok && p.doc.nodes.some((n) => n.id === nodeId);
    });

  return (
    <div className="space-y-6">
      <Link to="/infraestrutura" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
        <ArrowLeft className="size-3.5" /> Infraestrutura
      </Link>
      <PageHeader
        eyebrow={env.code}
        title={env.name}
        description={env.description}
        actions={
          <>
            <IntegrityBadge state={env.integrity} />
            <Button asChild>
              <Link to="/mudancas/nova">
                <Plus /> Nova versão
              </Link>
            </Button>
          </>
        }
      />

      <dl className="panel grid grid-cols-2 gap-4 p-4 md:grid-cols-5">
        <Field label="Categoria">{env.category}</Field>
        <Field label="Responsável">{env.owner}</Field>
        <Field label="Cadastro">{fmtDate(env.createdAt)}</Field>
        <Field label="Equipamentos">
          <span className="font-mono">{parsed?.ok ? parsed.doc.nodes.length : 0}</span>
        </Field>
        <Field label="Versões">
          <span className="font-mono">{envVersions.length}</span>
        </Field>
      </dl>

      {!current ? (
        <div className="panel flex flex-col items-center gap-3 p-10 text-center">
          <FileJson className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nenhuma topologia cadastrada. Envie o primeiro arquivo JSON ou Draw.io.</p>
          <Button asChild><Link to="/mudancas/nova">Enviar topologia</Link></Button>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <Panel
            title="Topologia"
            icon={<Network />}
            actions={
              <div className="flex items-center gap-3">
                <div className="hidden items-center gap-2 sm:flex">
                  <Switch id="diff" checked={showDiff} onCheckedChange={setShowDiff} disabled={!prev} />
                  <Label htmlFor="diff" className="text-xs text-muted-foreground">Destacar mudanças</Label>
                </div>
                <Select value={current.id} onValueChange={(v) => { setVersionId(v); setSelected(null); }}>
                  <SelectTrigger className="h-8 w-28 font-mono text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {envVersions.map((v) => <SelectItem key={v.id} value={v.id} className="font-mono">{v.version}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            }
          >
            {parsed?.ok ? (
              <>
                <TopologyView
                  doc={parsed.doc}
                  marks={diffView.marks}
                  linkMarks={diffView.linkMarks}
                  selectedId={selected?.id}
                  onSelect={setSelected}
                />
                <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border-2 border-success" /> Adicionado</span>
                  <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border-2 border-warning" /> Modificado</span>
                  {diffView.diff && diffView.diff.removedNodes.length > 0 && (
                    <span className="text-destructive">
                      Removidos desde {prev?.version}: {diffView.diff.removedNodes.map((n) => n.name).join(", ")}
                    </span>
                  )}
                  <span className="ml-auto font-mono">arraste · role para zoom · clique num equipamento</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-destructive">Arquivo inválido: {parsed && !parsed.ok && parsed.error}</p>
            )}
          </Panel>

          <div className="space-y-6">
            <Panel title={selected ? "Equipamento" : "Versão selecionada"} icon={selected ? <DeviceIcon type={selected.type} /> : <FileJson />}>
              {selected ? (
                <dl className="space-y-3">
                  <Field label="Identificador"><span className="font-mono">{selected.id}</span></Field>
                  <Field label="Nome lógico"><span className="font-mono">{selected.name}</span></Field>
                  <Field label="Tipo">{DEVICE_LABEL[selected.type]}</Field>
                  <Field label="Descrição">{selected.description || "—"}</Field>
                  <Field label="Ambiente">{env.name}</Field>
                  <Field label="Incluído na versão"><span className="font-mono">{introducedIn(selected.id)?.version ?? "—"}</span></Field>
                  <Field label="Mudanças relacionadas">
                    <div className="flex flex-wrap gap-1.5">
                      {relatedChanges(selected.id).map((c) => (
                        <Link key={c.id} to="/mudancas/$changeId" params={{ changeId: c.id }} className="font-mono text-xs text-primary hover:underline">{c.id}</Link>
                      ))}
                    </div>
                  </Field>
                </dl>
              ) : (
                <dl className="space-y-3">
                  <Field label="Versão"><span className="font-mono">{current.version}</span></Field>
                  <Field label="Arquivo"><span className="font-mono text-xs break-all">{current.fileName}</span></Field>
                  {current.pageName && <Field label="Página Draw.io">{current.pageName}</Field>}
                  <Field label="SHA-256"><HashText hash={current.hash} /></Field>
                  <Field label="Publicação"><ChangeStatusBadge status={current.publication} /></Field>
                  <Field label="Registrado por">{current.createdBy} · {fmtDate(current.createdAt)}</Field>
                  <Button variant="outline" size="sm" className="w-full" onClick={() => downloadFile(current)}>
                    <Download /> Baixar JSON normalizado
                  </Button>
                </dl>
              )}
            </Panel>
          </div>
        </div>
      )}

      <Panel title="Histórico de versões" icon={<FileJson />}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Versão</TableHead>
              <TableHead>Arquivo</TableHead>
              <TableHead>SHA-256</TableHead>
              <TableHead>Anterior</TableHead>
              <TableHead>Publicação</TableHead>
              <TableHead>Data</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...envVersions].reverse().map((v) => (
              <TableRow key={v.id}>
                <TableCell className="font-mono font-semibold">{v.version}</TableCell>
                <TableCell className="font-mono text-xs">{v.fileName}</TableCell>
                <TableCell><HashText hash={v.hash} short /></TableCell>
                <TableCell className="font-mono text-xs">{envVersions.find((p) => p.id === v.previousVersionId)?.version ?? "—"}</TableCell>
                <TableCell><ChangeStatusBadge status={v.publication} /></TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{fmtDate(v.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Histórico de mudanças" icon={<GitCommitHorizontal />}>
          <ul className="divide-y">
            {envChanges.length === 0 && <li className="py-3 text-sm text-muted-foreground">Sem mudanças.</li>}
            {envChanges.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link to="/mudancas/$changeId" params={{ changeId: c.id }} className="text-sm font-medium hover:text-primary">{c.title}</Link>
                  <p className="font-mono text-[11px] text-muted-foreground">{c.id} · {CHANGE_TYPE_LABEL[c.type]} · {fmtDate(c.createdAt)}</p>
                </div>
                <ChangeStatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Evidências blockchain" icon={<Link2 />}>
          <ul className="divide-y">
            {envRecords.length === 0 && <li className="py-3 text-sm text-muted-foreground">Nenhuma evidência registrada.</li>}
            {envRecords.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link to="/registros/$recordId" params={{ recordId: r.id }} className="font-mono text-sm hover:text-primary">{r.id}</Link>
                  <p className="font-mono text-[11px] text-muted-foreground">{r.metadata.version} · {r.txHash ? `${r.txHash.slice(0, 16)}…` : "sem transação"}</p>
                </div>
                {r.isMock && <MockTag />}
                <ChangeStatusBadge status={r.status} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
