import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Download, ExternalLink, FileJson, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DiffReport } from "@/components/icl/diff-report";
import { Field, HashText, PageHeader, Panel } from "@/components/icl/status";
import { importTopology, type ImportedTopology } from "@/lib/icl/drawio";
import { sha256Hex } from "@/lib/icl/hash";
import { LedgerApiError, ledgerApi } from "@/lib/icl/ledger-api";
import { latestVersion, useIcl } from "@/lib/icl/store";
import { diffTopologies, topologyForVersion } from "@/lib/icl/topology";
import type { TopologyDocument, TopologyVersion } from "@/lib/icl/types";
import { restoreWalletSession, signCardanoTransaction, submitCardanoTransaction } from "@/lib/icl/wallet";
import { useWallet } from "@/lib/icl/wallet-store";
import { listWalletVersions, saveWalletVersion } from "@/lib/icl/workspace";

export const Route = createFileRoute("/mudancas/nova")({
  head: () => ({
    meta: [
      { title: "Enviar e assinar topologia — ICL" },
      {
        name: "description",
        content: "Importe, assine e compare uma versão de topologia Draw.io ou JSON.",
      },
    ],
  }),
  component: NewChange,
});

function suggestNext(v?: string) {
  if (!v) return "v1.0";
  const m = v.match(/^v?(\d+)(?:\.(\d+))?/);
  return m ? `v${Number(m[1]) + 1}.0` : `${v}-next`;
}

function downloadTopologyJson(doc: TopologyDocument, fileName: string) {
  const baseName = fileName.replace(/\.[^.]+$/, "") || "topologia";
  const blob = new Blob([`${JSON.stringify(doc, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${baseName}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function NewChange() {
  const navigate = useNavigate();
  const { versions } = useIcl();
  const { session, api: activeApi } = useWallet();
  const prev = latestVersion(versions, "wallet-topologies");
  const [version, setVersion] = useState("");
  const [upload, setUpload] = useState<
    (ImportedTopology & { name: string; hash: string; size: number }) | null
  >(null);
  const [pageId, setPageId] = useState("");
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const [versionError, setVersionError] = useState("");
  const [publishedTx, setPublishedTx] = useState<{ txId: string; confirmed: boolean; explorerUrl: string | null } | null>(null);
  const [estimatedFee, setEstimatedFee] = useState<number | null>(null);
  const [pendingVersion, setPendingVersion] = useState<TopologyVersion | null>(null);
  const uploadSequence = useRef(0);
  const page = upload?.pages.find((candidate) => candidate.id === pageId);
  const file = useMemo(
    () =>
      upload && page?.doc
        ? { ...upload, doc: page.doc, pageId: page.id, pageName: page.name }
        : null,
    [upload, page],
  );
  const versionValue = version || suggestNext(prev?.version);

  const onFile = async (selected: File | undefined) => {
    uploadSequence.current += 1;
    const sequence = uploadSequence.current;
    setUpload(null);
    setPendingVersion(null);
    setFileError("");
    if (!selected) return;
    setReading(true);
    try {
      if (selected.size > 2_000_000)
        throw new Error("O arquivo excede o limite de 2 MB nesta PoC local.");
      const bytes = await selected.arrayBuffer();
      const imported = importTopology(bytes, selected.name);
      const hash = await sha256Hex(bytes);
      if (sequence !== uploadSequence.current) return;
      setUpload({ ...imported, name: selected.name, hash, size: selected.size });
      setPageId(
        imported.pages.find((candidate) => candidate.doc)?.id ?? imported.pages[0]?.id ?? "",
      );
    } catch (error) {
      if (sequence === uploadSequence.current)
        setFileError(error instanceof Error ? error.message : "Falha ao ler o arquivo.");
    } finally {
      if (sequence === uploadSequence.current) setReading(false);
    }
  };

  const diff = useMemo(() => {
    if (!file || !prev) return null;
    const previous = topologyForVersion(prev);
    return previous.ok ? diffTopologies(previous.doc, file.doc) : null;
  }, [file, prev]);

  const submit = async () => {
    setFileError("");
    setVersionError("");
    if (!file) {
      setFileError("Escolha um arquivo de topologia válido.");
      return;
    }
    if (!session) {
      setFileError("Conecte uma carteira antes de salvar a topologia.");
      return;
    }
    const existing = versions.find((item) => item.version === versionValue) ??
      (pendingVersion?.version === versionValue ? pendingVersion : undefined);
    if (existing && (existing.hash !== file.hash || existing.fileName !== file.name)) {
      setVersionError("Este identificador já foi usado com outro arquivo. Escolha outra versão.");
      return;
    }
    setBusy(true);
    let attemptedVersion: TopologyVersion | null = null;
    try {
      if (existing?.txId) {
        const evidence = await ledgerApi.cardanoTransactionEvidence(existing.txId);
        if (evidence.metadata.version_id !== existing.id || evidence.metadata.sha256 !== existing.hash) {
          throw new Error("Os metadados encontrados na rede não correspondem à versão local.");
        }
        if (evidence.confirmed) {
          const confirmed = { ...existing, publication: "confirmed" as const };
          await saveWalletVersion(session.address, confirmed);
          setPublishedTx({ txId: existing.txId, confirmed: true, explorerUrl: evidence.explorer_url });
          const updatedHistory = await listWalletVersions(session.address);
          useIcl.getState().loadWalletHistory(session.address, updatedHistory);
          toast.success("Transação confirmada em bloco na Cardano Preview");
          return;
        }
        setFileError("A transação já foi enviada. Ela ainda está aguardando confirmação/indexação; aguarde e tente consultar novamente.");
        return;
      }
      const wallet = activeApi
        ? { provider: { id: session.provider.id, name: session.provider.name, enable: async () => activeApi }, api: activeApi, address: session.address }
        : await restoreWalletSession(session);
      if (!activeApi) useWallet.setState({ api: wallet.api });
      const newVersion: TopologyVersion = existing ?? {
          id: `ver-${crypto.randomUUID()}`,
          environmentId: "wallet-topologies",
          fileName: file.name,
          version: versionValue,
          content: file.content,
          originalBase64: file.originalBase64,
          normalized: file.doc,
          sourceFormat: file.sourceFormat,
          pageId: file.pageId,
          pageName: file.pageName,
          hash: file.hash,
          createdAt: new Date().toISOString(),
          createdBy: session.address,
          previousVersionId: prev?.id ?? null,
          publication: "awaiting_signature",
          recordId: null,
        };
      const previousVersion = versions.find((item) => item.id === newVersion.previousVersionId);
      attemptedVersion = newVersion;
      const prepared = await ledgerApi.prepareCardanoTransaction({
        address: session.address,
        version_id: newVersion.id,
        sha256: newVersion.hash,
        recorded_at: newVersion.createdAt,
        previous_version_id: newVersion.previousVersionId,
      });
      setEstimatedFee(prepared.fee_lovelace);
      newVersion.feeLovelace = prepared.fee_lovelace;
      newVersion.publication = "awaiting_signature";
      await saveWalletVersion(session.address, newVersion);
      setPendingVersion(newVersion);
      setFileError("A transação está pronta. A Lace abrirá para revisar a rede Preview, o destino e a taxa estimada.");
      const witnessSet = await signCardanoTransaction(wallet, prepared.transaction_cbor);
      const assembled = await ledgerApi.assembleCardanoTransaction({
        address: session.address,
        transaction_cbor: prepared.transaction_cbor,
        witness_set_cbor: witnessSet,
      });
      if (assembled.transaction_id !== prepared.transaction_id) throw new Error("O Tx ID mudou após a assinatura; a transação foi cancelada.");
      const submittedId = await submitCardanoTransaction(wallet, assembled.transaction_cbor);
      if (submittedId !== prepared.transaction_id) throw new Error("A Lace retornou um Tx ID diferente do preparado. Não marquei a versão como registrada.");
      newVersion.publication = "submitted";
      newVersion.txId = submittedId;
      newVersion.recordId = submittedId;
      await saveWalletVersion(session.address, newVersion);
      setPendingVersion(null);
      const pendingHistory = await listWalletVersions(session.address);
      useIcl.getState().loadWalletHistory(session.address, pendingHistory);
      setPublishedTx({ txId: submittedId, confirmed: false, explorerUrl: `https://preview.cardanoscan.io/transaction/${submittedId}` });
      setFileError("");
      toast.success("Transação enviada à Cardano Preview", { description: "Aguardando inclusão e indexação em bloco." });
      // Blockfrost indexes shortly after inclusion. Only show the immutable-proof
      // state after the transaction and its committed metadata are read back.
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 5_000));
        try {
          const evidence = await ledgerApi.cardanoTransactionEvidence(submittedId);
          if (evidence.metadata.version_id !== newVersion.id || evidence.metadata.sha256 !== newVersion.hash) {
            throw new Error("Os metadados consultados na rede não correspondem à versão enviada.");
          }
          if (evidence.confirmed) {
            newVersion.publication = "confirmed";
            await saveWalletVersion(session.address, newVersion);
            setPublishedTx({ txId: submittedId, confirmed: true, explorerUrl: evidence.explorer_url });
            toast.success("Hash confirmado em bloco na Cardano Preview");
            break;
          }
        } catch (verifyError) {
          if (!(verifyError instanceof LedgerApiError && verifyError.status === 404)) throw verifyError;
        }
      }
      const history = await listWalletVersions(session.address);
      useIcl.getState().loadWalletHistory(session.address, history);
      const latest = history.find((item) => item.id === newVersion.id);
      if (previousVersion && latest) void navigate({ to: "/comparacao", search: { env: "wallet-topologies", from: previousVersion.id, to: latest.id } });
      else void navigate({ to: "/" });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Não foi possível registrar esta versão na Cardano Preview.");
      if (attemptedVersion) {
        setVersion(attemptedVersion.version);
        setPendingVersion(attemptedVersion);
      }
      const txId = attemptedVersion?.txId ?? existing?.txId;
      if (txId) setPublishedTx({ txId, confirmed: attemptedVersion?.publication === "confirmed" || existing?.publication === "confirmed", explorerUrl: `https://preview.cardanoscan.io/transaction/${txId}` });
      const failedHistory = await listWalletVersions(session.address).catch(() => null);
      if (failedHistory) useIcl.getState().loadWalletHistory(session.address, failedHistory);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-3.5" />
        Dashboard
      </Link>
      <PageHeader
        eyebrow={`Organização · ${session?.provider.name ?? "Carteira"}`}
        title="Enviar topologia"
        description="O hash SHA-256 do arquivo é registrado em uma transação Cardano Preview assinada pela carteira. O arquivo da topologia permanece neste navegador."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="1. Importe o arquivo" icon={<FileJson />}>
            <div className="grid gap-4 sm:grid-cols-2">
              <dl className="space-y-3 rounded-md border bg-surface p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Versão anterior
                </p>
                <Field label="Arquivo">
                  <span className="font-mono text-xs">{prev?.fileName ?? "— primeira versão"}</span>
                </Field>
                <Field label="Versão">
                  <span className="font-mono">{prev?.version ?? "—"}</span>
                </Field>
                <Field label="SHA-256">
                  <HashText hash={prev?.hash} short />
                </Field>
              </dl>
              <div className="space-y-3">
                <Label
                  htmlFor="topology-file"
                  className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-primary/50 bg-primary/5 p-6 text-center transition hover:bg-primary/10"
                >
                  <Upload className="size-6 text-primary" />
                  <span className="max-w-full break-all text-sm font-medium">
                    {upload?.name ?? "Escolher arquivo Draw.io"}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    diagrams.net · também aceita JSON · até 2 MB
                  </span>
                </Label>
                <input
                  id="topology-file"
                  type="file"
                  accept=".drawio,.json,application/xml,text/xml,application/json"
                  className="sr-only"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    event.target.value = "";
                    void onFile(selected);
                  }}
                />
                {reading && (
                  <p className="text-xs text-muted-foreground">Lendo arquivo e calculando hash…</p>
                )}
                {upload && (
                  <dl className="grid grid-cols-2 gap-3 border-y py-3">
                    <Field label="Tamanho">
                      <span className="font-mono text-xs">
                        {upload.size.toLocaleString("pt-BR")} bytes
                      </span>
                    </Field>
                    <Field label="Página">
                      <span className="text-xs">{page?.name ?? "—"}</span>
                    </Field>
                  </dl>
                )}
                {upload?.sourceFormat === "drawio" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="drawio-page">Página Draw.io incluída na assinatura</Label>
                    <Select value={pageId} onValueChange={setPageId}>
                      <SelectTrigger id="drawio-page">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {upload.pages.map((candidate) => (
                          <SelectItem key={candidate.id} value={candidate.id}>
                            {candidate.name}
                            {candidate.error ? " · inválida" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {page?.error && <p className="text-xs text-destructive">{page.error}</p>}
                  </div>
                )}
                <Field label="SHA-256 · arquivo original">
                  <HashText hash={upload?.hash} />
                </Field>
                {file && (
              <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => downloadTopologyJson(file.doc, file.name)}
                  >
                    <Download />
                    Baixar JSON normalizado
                  </Button>
                )}
                {fileError && (
                  <p role="alert" className="text-xs text-destructive">
                    {fileError}
                  </p>
                )}
              </div>
            </div>
          </Panel>

          <Panel title="2. Confira o que mudou" icon={<FileJson />}>
            {diff ? (
              <DiffReport diff={diff} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {prev
                  ? "Escolha o arquivo editado para comparar com a versão anterior."
                  : "Esta será a V1 da carteira; não existe uma versão anterior."}
              </p>
            )}
          </Panel>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Panel title="Salvar versão">
            <Field label="Carteira">
              <span className="break-all font-mono text-xs">{session?.address}</span>
            </Field>
            <Field label="Histórico">
              <span className="font-mono">
                {prev?.version ?? "V1"} → {versionValue}
              </span>
            </Field>
            <Field label="Equipamentos e conexões">
              {file ? (
                <span className="font-mono">
                  {file.doc.nodes.length} equipamentos · {file.doc.links.length} conexões
                </span>
              ) : (
                "Selecione um arquivo"
              )}
            </Field>
            {estimatedFee !== null && <Field label="Taxa estimada"><span className="font-mono">{(estimatedFee / 1_000_000).toFixed(6)} tADA</span></Field>}
            <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">A transação cria uma saída de 2 tADA para a própria carteira. O saldo precisa cobrir essa saída e a taxa; a Lace mostrará os valores finais antes da assinatura.</p>
            <div className="mt-4 space-y-1.5">
              <Label htmlFor="version-label">Identificador da versão</Label>
              <Input
                id="version-label"
                className="font-mono"
                value={versionValue}
                onChange={(event) => setVersion(event.target.value)}
              />
              {versionError && (
                <p role="alert" className="text-xs text-destructive">
                  {versionError}
                </p>
              )}
            </div>
            <Button
              className="mt-4 w-full"
              onClick={() => void submit()}
              disabled={busy || reading || !file || Boolean(page?.error)}
            >
              <Upload />
              {busy ? "Preparando, assinando e verificando…" : `Registrar ${versionValue} na Cardano`}
            </Button>
            {publishedTx && (
              <div role="status" className="mt-3 space-y-2 rounded-md border bg-surface p-3 text-xs">
                <p className="font-semibold">{publishedTx.confirmed ? "Confirmada em bloco na Cardano Preview" : "Enviada; confirmação em andamento"}</p>
                <p className="break-all font-mono">Tx ID: {publishedTx.txId}</p>
                {publishedTx.explorerUrl && <a className="inline-flex items-center gap-1 text-primary underline" href={publishedTx.explorerUrl} target="_blank" rel="noreferrer">Verificar no CardanoScan <ExternalLink className="size-3" /></a>}
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              A blockchain recebe somente hash SHA-256, identificador e vínculo com a versão anterior. A Lace mostra e solicita aprovação da taxa antes do envio. O arquivo é guardado neste navegador.
            </p>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
