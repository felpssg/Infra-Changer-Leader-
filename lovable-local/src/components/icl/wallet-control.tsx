import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, LoaderCircle, RefreshCw, Unplug, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useIcl } from "@/lib/icl/store";
import {
  connectWallet,
  detectWallets,
  walletErrorMessage,
  type WalletProvider,
} from "@/lib/icl/wallet";
import { useWallet } from "@/lib/icl/wallet-store";
import { listWalletVersions } from "@/lib/icl/workspace";

export function WalletPanel() {
  const { session, connect } = useWallet();
  const [providers, setProviders] = useState<WalletProvider[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detected, setDetected] = useState(false);
  const [stage, setStage] = useState("");

  const refresh = useCallback(() => {
    const injected = window as unknown as { cardano?: unknown };
    const available = detectWallets(injected.cardano);
    setProviders(available);
    setSelected((current) =>
      available.some((p) => p.id === current) ? current : (available[0]?.id ?? ""),
    );
    setDetected(true);
  }, []);
  useEffect(() => {
    refresh();
    let settled = false;
    const poll = window.setInterval(() => {
      const injected = window as unknown as { cardano?: unknown };
      const available = detectWallets(injected.cardano);
      if (available.length) {
        settled = true;
        setProviders(available);
        setSelected((current) =>
          available.some((p) => p.id === current) ? current : (available[0]?.id ?? ""),
        );
        setDetected(true);
        window.clearInterval(poll);
      }
    }, 300);
    const stop = window.setTimeout(() => {
      if (!settled) setDetected(true);
      window.clearInterval(poll);
    }, 6_000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(stop);
    };
  }, [refresh]);

  const openWorkspace = async () => {
    const provider = providers.find((p) => p.id === selected);
    if (!provider) return;
    setBusy(true);
    setError("");
    try {
      const wallet = await connectWallet(provider, setStage);
      setStage("Abrindo o espaço de trabalho desta carteira…");
      const versions = await listWalletVersions(wallet.address);
      useIcl.getState().loadWalletHistory(wallet.address, versions);
      connect(wallet);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : walletErrorMessage(cause));
    } finally {
      setBusy(false);
      setStage("");
    }
  };

  if (session) {
    return (
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Conectada · {session.provider.name}</Badge>
          <Badge variant="warning">Preview · testnet</Badge>
        </div>
        <code className="block break-all text-xs text-muted-foreground">{session.address}</code>
        <p className="flex items-start gap-2 text-xs text-success">
          <CheckCircle2 className="size-4 shrink-0" />A dashboard está aberta no espaço de trabalho
          vinculado a esta carteira.
        </p>
        <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Os arquivos e a visualização ficam neste navegador, separados pelo endereço conectado. Ao
          publicar uma versão, somente o hash e os metadados de prova são enviados à Cardano Preview.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            useIcl.getState().clearWalletHistory();
            useWallet.getState().disconnect();
            setError("");
          }}
        >
          <Unplug />
          Desconectar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Wallet className="size-4 text-primary" />
          Entrar com carteira Cardano
        </h2>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Atualizar conexões"
          title="Detectar carteiras novamente"
          onClick={refresh}
          disabled={busy}
        >
          <RefreshCw />
        </Button>
      </div>
      <p className="text-muted-foreground">
        Conecte sua carteira para abrir o espaço de trabalho desta organização. A entrada usa a
        permissão CIP-30 da carteira; não pede assinatura de login.
      </p>
      {providers.length ? (
        <>
          <Select value={selected} onValueChange={setSelected} disabled={busy}>
            <SelectTrigger aria-label="Provedor de carteira">
              <SelectValue placeholder="Selecione uma carteira" />
            </SelectTrigger>
            <SelectContent>
              {providers.map((provider) => (
                <SelectItem key={provider.id} value={provider.id}>
                  {provider.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            className="w-full"
            onClick={() => void openWorkspace()}
            disabled={busy || !selected}
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <Wallet />}
            {busy ? stage || "Conectando…" : "Conectar e abrir dashboard"}
          </Button>
          <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Aprove a conexão na carteira e mantenha a rede Preview selecionada. A dashboard abre
            assim que o endereço for reconhecido.
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">
          {detected
            ? "Nenhuma carteira CIP-30 foi encontrada neste navegador. Ative a extensão e tente novamente."
            : "Procurando carteiras compatíveis…"}
        </p>
      )}
      {error && (
        <p role="alert" className="border-l-2 border-destructive pl-3 text-xs text-destructive">
          {error}
        </p>
      )}
      <p className="border-t pt-3 text-xs text-muted-foreground">
        A aplicação nunca pede frase-semente ou chave privada. Conectar não movimenta ADA nem envia
        uma transação.
      </p>
    </div>
  );
}
