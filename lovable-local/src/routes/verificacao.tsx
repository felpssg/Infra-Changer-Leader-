import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, ExternalLink, HelpCircle, ScanSearch, Upload, XCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, HashText, MockTag, PageHeader, Panel, ResultBadge } from "@/components/icl/status";
import { fmtDate } from "@/lib/icl/format";
import { compareHashes, explorerUrl, sha256Hex } from "@/lib/icl/hash";
import { ledgerApi, LedgerApiError } from "@/lib/icl/ledger-api";
import { useIcl } from "@/lib/icl/store";
import type { Verification } from "@/lib/icl/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/verificacao")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Verificação de integridade — ICL" },
      { name: "description", content: "Compare o hash de arquivos Draw.io e JSON com metadados confirmados na Cardano Preview." },
      { property: "og:title", content: "Verificação de integridade — ICL" },
      { property: "og:description", content: "MATCH, MISMATCH, NOT FOUND ou ERROR para cada arquivo verificado." },
    ],
  }),
  component: VerifyPage,
});

const RESULT_UI = {
  MATCH: { icon: CheckCircle2, cls: "border-success/50 bg-success/10 text-success", text: "Arquivo íntegro: os bytes conferem com o SHA-256 confirmado na Cardano Preview." },
  MISMATCH: { icon: XCircle, cls: "border-destructive/50 bg-destructive/10 text-destructive", text: "Divergência: o SHA-256 do arquivo não corresponde ao hash publicado na Cardano." },
  NOT_FOUND: { icon: HelpCircle, cls: "border-warning/50 bg-warning/10 text-warning", text: "Referência não encontrada para esta versão." },
  PENDING: { icon: HelpCircle, cls: "border-warning/50 bg-warning/10 text-warning", text: "A transação ainda não foi confirmada em bloco; não há prova final para validar." },
  ERROR: { icon: AlertTriangle, cls: "border-destructive/50 bg-destructive/10 text-destructive", text: "Não foi possível concluir a verificação." },
};

function VerifyPage() {
  const { environments, versions, records, verifications, addVerification } = useIcl();
  const [envId, setEnvId] = useState(environments[0]?.id ?? "");
  const envVersions = versions.filter((v) => v.environmentId === envId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [versionId, setVersionId] = useState<string>("");
  const selectedVersion = envVersions.find((v) => v.id === versionId) ?? envVersions[0];
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ v: Verification; reason?: string | undefined } | null>(null);

  const run = async () => {
    if (!file || !selectedVersion) return;
    setBusy(true);
    let computed = "";
    try {
      computed = await sha256Hex(await file.arrayBuffer());
      const localRecord = records.find((record) => record.id === selectedVersion.recordId || record.versionId === selectedVersion.id);
      const txId = selectedVersion.txId ?? localRecord?.txHash ?? null;
      let outcome: Verification["result"];
      let registeredHash: string | null = null;
      let reason: string | undefined;
      let block: string | null = null;
      const source: NonNullable<Verification["source"]> = txId ? "cardano" : "local";

      if (!txId) {
        outcome = "NOT_FOUND";
        reason = "Esta versão ainda não tem um Tx ID Cardano. O hash local, sozinho, não é uma prova imutável.";
      } else {
        const evidence = await ledgerApi.cardanoTransactionEvidence(txId);
        block = evidence.block;
        registeredHash = evidence.metadata.sha256;
        const metadataMatchesVersion =
          evidence.metadata.app === "ictl" &&
          evidence.metadata.schema === 1 &&
          evidence.metadata.version_id === selectedVersion.id &&
          evidence.metadata.previous_version_id === selectedVersion.previousVersionId &&
          evidence.metadata.recorded_at === selectedVersion.createdAt &&
          evidence.metadata.sha256 === selectedVersion.hash;
        if (!evidence.confirmed) {
          outcome = "PENDING";
          reason = "A transação foi localizada, mas ainda não consta em um bloco indexado.";
        } else if (!metadataMatchesVersion) {
          outcome = "ERROR";
          reason = "Os metadados confirmados não correspondem à versão do histórico local. Confira o Tx ID no CardanoScan.";
        } else {
          outcome = compareHashes(registeredHash, computed);
        }
      }

      const v = addVerification({
        fileName: file.name,
        environmentId: envId,
        versionId: selectedVersion.id,
        registeredHash,
        computedHash: computed,
        result: outcome,
        at: new Date().toISOString(),
        recordId: txId,
        referenceIsMock: false,
        source,
        block,
      });
      setResult({ v, reason });
    } catch (e) {
      const v = addVerification({
        fileName: file.name,
        environmentId: envId,
        versionId: selectedVersion.id,
        registeredHash: null,
        computedHash: computed,
        result: "ERROR",
        at: new Date().toISOString(),
        recordId: selectedVersion.txId ?? records.find((record) => record.versionId === selectedVersion.id)?.txHash ?? null,
        referenceIsMock: false,
        source: selectedVersion.txId ? "cardano" : "local",
      });
      setResult({
        v,
        reason: e instanceof LedgerApiError ? e.message : e instanceof Error ? e.message : "Falha ao ler o arquivo.",
      });
    } finally {
      setBusy(false);
    }
  };

  const ui = result ? RESULT_UI[result.v.result] : null;
  const txId = result?.v.recordId;
  const history = [...verifications].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Integridade"
        title="Verificação de integridade"
        description="Compare os bytes do arquivo com o SHA-256 confirmado nos metadados da transação Cardano Preview. A verificação consulta a rede; o arquivo permanece local."
      />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Panel title="Arquivo e referência" icon={<ScanSearch />}>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Ambiente</Label>
              <Select value={envId} onValueChange={(v) => { setEnvId(v); setVersionId(""); setResult(null); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {environments.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Topologia / versão</Label>
              <Select value={selectedVersion?.id ?? ""} onValueChange={(v) => { setVersionId(v); setResult(null); }} disabled={envVersions.length === 0}>
                <SelectTrigger className="font-mono"><SelectValue placeholder="Sem versões" /></SelectTrigger>
                <SelectContent>
                  {envVersions.map((v) => <SelectItem key={v.id} value={v.id} className="font-mono">{v.version} · {v.fileName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Label htmlFor="vfile" className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-primary/50 bg-primary/5 p-6 text-center transition hover:bg-primary/10">
              <Upload className="size-6 text-primary" />
              <span className="max-w-full break-all text-sm font-medium">{file ? file.name : "Selecionar arquivo Draw.io / JSON"}</span>
              <span className="text-[11px] text-muted-foreground">Topologia ou configuração exportada</span>
            </Label>
            <input id="vfile" type="file" accept=".drawio,.json,application/json,application/xml,text/xml,.txt,.cfg" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); }} />
            {file && <p className="font-mono text-xs text-muted-foreground">{file.size.toLocaleString("pt-BR")} bytes · arquivo inteiro · {result ? "Verificação concluída (local)" : "Pronto para verificar"}</p>}
            <Button className="w-full" onClick={() => void run()} disabled={!file || !selectedVersion || busy}>
              {busy ? "Consultando Cardano e comparando…" : "Verificar arquivo e transação"}
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Calcula o SHA-256 do arquivo inteiro e consulta o Tx ID salvo para a versão. Só mostra MATCH quando a transação está confirmada e os metadados identificam a versão selecionada.
            </p>
          </div>
        </Panel>

        <div className="space-y-6">
          {result && ui ? (
            <section className={cn("rounded-lg border p-5", ui.cls)}>
              <div className="flex items-center gap-3">
                <ui.icon className="size-8" />
                <div>
                  <p className="font-mono text-2xl font-bold tracking-wide">{result.v.result.replace("_", " ")}</p>
                  <p className="text-xs font-semibold">
                    {result.v.source === "cardano" ? (result.v.result === "PENDING" ? "CARDANO PREVIEW · AGUARDANDO BLOCO" : result.v.result === "ERROR" ? "CARDANO PREVIEW · VERIFICAÇÃO COM ERRO" : "CARDANO PREVIEW · CONSULTA ON-CHAIN") : "LOCAL · sem transação Cardano"}
                  </p>
                  <p className="text-sm opacity-90">{ui.text}</p>
                </div>
                {result.v.referenceIsMock && <MockTag className="ml-auto" label="Referência de demonstração" />}
              </div>
              {result.reason && <p className="mt-3 text-sm">{result.reason}</p>}
              {result.v.referenceIsMock && (
                <p className="mt-3 text-xs opacity-90">
                  A referência usada é um registro MOCK de demonstração, não uma evidência real da Cardano Preview.
                </p>
              )}
              <dl className="mt-5 grid gap-4 rounded-md border border-border bg-card p-4 text-foreground sm:grid-cols-2">
                <Field label="Arquivo"><span className="font-mono text-xs">{result.v.fileName}</span></Field>
                <Field label="Ambiente / versão">{environments.find((e) => e.id === result.v.environmentId)?.name} · <span className="font-mono">{selectedVersion?.version}</span></Field>
                <Field label="Hash registrado" className="sm:col-span-2"><HashText hash={result.v.registeredHash} /></Field>
                <Field label="Hash calculado" className="sm:col-span-2"><HashText hash={result.v.computedHash} /></Field>
                <Field label="Data da verificação">{fmtDate(result.v.at)}</Field>
                  <Field label="ID da transação">
                  {txId ? (
                    <a href={explorerUrl(txId)} target="_blank" rel="noreferrer" className="font-mono text-xs text-primary hover:underline">{txId.slice(0, 20)}…</a>
                  ) : "—"}
                </Field>
                <Field label="Explorer">
                  {txId ? <a href={explorerUrl(txId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">CardanoScan Preview <ExternalLink className="size-3.5" /></a> : <span className="text-xs text-muted-foreground">Sem Tx ID</span>}
                </Field>
                {result.v.block && <Field label="Bloco Cardano"><span className="font-mono text-xs">{result.v.block}</span></Field>}
              </dl>
            </section>
          ) : (
            <div className="panel grid min-h-60 place-items-center bg-grid p-10 text-center">
              <div>
                <ScanSearch className="mx-auto size-10 text-primary/60" />
                <p className="mt-3 text-sm text-muted-foreground">Selecione a versão e o arquivo para verificar.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2 font-mono text-[11px]">
                  <ResultBadge result="MATCH" /><ResultBadge result="MISMATCH" /><ResultBadge result="NOT_FOUND" /><ResultBadge result="ERROR" />
                </div>
              </div>
            </div>
          )}

          <Panel title="Histórico de verificações">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Arquivo</TableHead>
                  <TableHead>Ambiente</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-mono text-xs">{v.id}</TableCell>
                    <TableCell className="font-mono text-xs">{v.fileName}</TableCell>
                    <TableCell className="text-sm">{environments.find((e) => e.id === v.environmentId)?.name}</TableCell>
                    <TableCell><span className="flex flex-wrap items-center gap-1.5"><ResultBadge result={v.result} /><span className="text-[11px] text-muted-foreground">{v.source === "cardano" ? "CARDANO PREVIEW" : v.referenceIsMock ? "MOCK" : "LOCAL"}</span>{v.referenceIsMock && <MockTag />}</span></TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{fmtDate(v.at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </div>
      </div>
    </div>
  );
}
