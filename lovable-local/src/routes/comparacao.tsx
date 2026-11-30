import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { z } from "zod";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DiffReport } from "@/components/icl/diff-report";
import { Field, HashText, MockTag, PageHeader, Panel } from "@/components/icl/status";
import type { NodeMark } from "@/components/icl/topology-canvas";
import { TopologyView } from "@/components/icl/topology-view";
import { useIcl } from "@/lib/icl/store";
import { diffTopologies, linkKey, topologyForVersion } from "@/lib/icl/topology";
import type { TopologyVersion } from "@/lib/icl/types";

export const Route = createFileRoute("/comparacao")({
  validateSearch: z.object({ env: z.string().optional(), from: z.string().optional(), to: z.string().optional() }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Comparação de versões — ICL" },
      { name: "description", content: "Compare duas versões de uma topologia: equipamentos e conexões adicionados, removidos e modificados." },
      { property: "og:title", content: "Comparação de versões — ICL" },
      { property: "og:description", content: "Diferenças gráficas e textuais entre versões de topologia." },
    ],
  }),
  component: ComparePage,
});

function VersionMeta({ v }: { v: TopologyVersion }) {
  const record = useIcl((s) => s.records.find((r) => r.id === v.recordId));
  return (
    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
      <Field label="SHA-256"><HashText hash={v.hash} short /></Field>
      <Field label="Transação">
        {v.txId ? <a className="font-mono text-xs text-primary underline" href={`https://preview.cardanoscan.io/transaction/${v.txId}`} target="_blank" rel="noreferrer">{v.txId.slice(0, 16)}… · Cardano Preview</a> : record?.txHash ? <span className="flex items-center gap-1.5"><HashText hash={record.txHash} short />{record.isMock && <MockTag />}</span> : <span className="text-xs text-muted-foreground">Aguardando publicação</span>}
      </Field>
      <Field label="Estado na rede"><span className="text-xs">{v.publication === "confirmed" ? "Confirmada em bloco" : v.publication === "submitted" ? "Enviada · aguardando bloco" : "Ainda não publicada"}</span></Field>
    </dl>
  );
}

function ComparePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { environments, versions } = useIcl();
  const envId = search.env ?? environments[0]?.id ?? "";
  const envVersions = versions.filter((v) => v.environmentId === envId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const from = envVersions.find((v) => v.id === search.from) ?? envVersions[0];
  const to = envVersions.find((v) => v.id === search.to) ?? envVersions.at(-1);

  const data = useMemo(() => {
    if (!from || !to) return null;
    const a = topologyForVersion(from);
    const b = topologyForVersion(to);
    if (!a.ok || !b.ok) return null;
    const diff = diffTopologies(a.doc, b.doc);
    const toMarks: Record<string, NodeMark> = {};
    diff.addedNodes.forEach((n) => (toMarks[n.id] = "added"));
    diff.modifiedNodes.forEach((m) => (toMarks[m.after.id] = "modified"));
    const fromMarks: Record<string, NodeMark> = {};
    diff.removedNodes.forEach((n) => (fromMarks[n.id] = "removed"));
    diff.modifiedNodes.forEach((m) => (fromMarks[m.before.id] = "modified"));
    const linkMarks: Record<string, "added"> = {};
    diff.addedLinks.forEach((l) => (linkMarks[linkKey(l)] = "added"));
    return { a: a.doc, b: b.doc, diff, toMarks, fromMarks, linkMarks };
  }, [from, to]);

  const set = (patch: Record<string, string | undefined>) =>
    void navigate({ search: (s) => ({ ...s, ...patch }) });

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Versionamento" title="Comparação de versões" description="Selecione a versão inicial e a final para ver o que mudou na topologia." />

      <div className="panel grid gap-4 p-4 sm:grid-cols-[1fr_1fr_auto_1fr] sm:items-end">
        <div className="space-y-1.5">
          <Label>Ambiente</Label>
          <Select value={envId} onValueChange={(v) => set({ env: v, from: undefined, to: undefined })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{environments.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Versão inicial</Label>
          <Select value={from?.id ?? ""} onValueChange={(v) => set({ from: v })}>
            <SelectTrigger className="font-mono"><SelectValue placeholder="—" /></SelectTrigger>
            <SelectContent>{envVersions.map((v) => <SelectItem key={v.id} value={v.id} className="font-mono">{v.version}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <ArrowRight className="mx-auto hidden size-4 text-muted-foreground sm:mb-2.5 sm:block" />
        <div className="space-y-1.5">
          <Label>Versão final</Label>
          <Select value={to?.id ?? ""} onValueChange={(v) => set({ to: v })}>
            <SelectTrigger className="font-mono"><SelectValue placeholder="—" /></SelectTrigger>
            <SelectContent>{envVersions.map((v) => <SelectItem key={v.id} value={v.id} className="font-mono">{v.version}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {!data || !from || !to ? (
        <div className="panel p-10 text-center text-sm text-muted-foreground">Este ambiente precisa de ao menos uma versão válida.</div>
      ) : (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title={`Inicial · ${from.version}`}>
              <TopologyView doc={data.a} marks={data.fromMarks} className="h-[380px]" />
              <VersionMeta v={from} />
            </Panel>
            <Panel title={`Final · ${to.version}`}>
              <TopologyView doc={data.b} marks={data.toMarks} linkMarks={data.linkMarks} className="h-[380px]" />
              <VersionMeta v={to} />
            </Panel>
          </div>
          <Panel title="Relatório de diferenças">
            <DiffReport diff={data.diff} />
          </Panel>
        </>
      )}
    </div>
  );
}
