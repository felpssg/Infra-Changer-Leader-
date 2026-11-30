import { useQuery } from "@tanstack/react-query";
import { useHydrated } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { getLedgerConfig, ledgerApi, ledgerKeys, type LedgerConfig } from "@/lib/icl/ledger-api";

export function useLedgerConfig(): LedgerConfig {
  return getLedgerConfig();
}

export function useLedgerHealth() {
  const cfg = useLedgerConfig();
  return useQuery({
    queryKey: ledgerKeys.health,
    queryFn: ledgerApi.health,
    enabled: cfg.kind === "ok",
    retry: 1,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** Exibe apenas o estado da API; versões privadas sempre vêm do histórico autenticado. */
export function LedgerStatusBadge() {
  const cfg = useLedgerConfig();
  const hydrated = useHydrated();
  const health = useLedgerHealth();

  if (cfg.kind !== "ok") {
    return <Badge variant="muted" title="VITE_LEDGER_API_BASE_URL não configurada">API ICTL: sem configuração</Badge>;
  }
  if (!hydrated || health.isPending) return <Badge variant="muted">API ICTL: verificando…</Badge>;
  if (health.isError) {
    return <Badge variant="destructive" title={health.error instanceof Error ? health.error.message : "Falha de conexão"}>API ICTL: indisponível</Badge>;
  }
  return (
    <Badge variant="success" title={cfg.baseUrl}>
      <span className="size-1.5 rounded-full bg-current pulse-dot" />
      API ICTL: online
    </Badge>
  );
}
