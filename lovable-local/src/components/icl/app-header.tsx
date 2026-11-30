import { Link } from "@tanstack/react-router";
import { Bell, Unplug } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useIcl } from "@/lib/icl/store";
import { useWallet } from "@/lib/icl/wallet-store";
import { fmtDate } from "@/lib/icl/format";
import { LedgerStatusBadge } from "@/components/icl/ledger-public";
import { MockTag } from "@/components/icl/status";

export function AppHeader() {
  const audit = useIcl((s) => s.audit);
  const address = useWallet((s) => s.session?.address ?? "");
  const alerts = audit
    .filter((a) => a.outcome === "error" || a.outcome === "pending")
    .slice(-5)
    .reverse();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/85 px-3 backdrop-blur md:px-5">
      <SidebarTrigger />
      <div className="hidden h-5 w-px bg-border md:block" />
      <div className="flex min-w-0 items-center gap-2">
        <Badge variant="outline" className="badge-network font-mono">
          <span className="size-1.5 rounded-full bg-current pulse-dot" />
          Cardano Preview
        </Badge>
        <span className="hidden sm:inline-flex">
          <LedgerStatusBadge />
        </span>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Notificações" className="relative">
              <Bell />
              {alerts.length > 0 && (
                <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-destructive" />
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <p className="border-b px-4 py-2.5 text-sm font-semibold">Alertas</p>
            <ul className="max-h-72 divide-y overflow-auto">
              {alerts.length === 0 && (
                <li className="px-4 py-3 text-sm text-muted-foreground">Nenhum alerta.</li>
              )}
              {alerts.map((a) => (
                <li key={a.id} className="px-4 py-2.5 text-sm">
                  <p className={a.outcome === "error" ? "text-destructive" : "text-warning"}>
                    {a.description}
                  </p>
                  {a.isMock && <MockTag />}
                  <p className="font-mono text-[11px] text-muted-foreground">{fmtDate(a.at)}</p>
                </li>
              ))}
            </ul>
            <Link
              to="/auditoria"
              className="block border-t px-4 py-2 text-xs text-primary hover:underline"
            >
              Ver auditoria completa
            </Link>
          </PopoverContent>
        </Popover>

        <div className="flex items-center gap-2 pl-1">
          <Avatar className="size-8 border">
            <AvatarFallback className="bg-secondary text-xs font-semibold">W</AvatarFallback>
          </Avatar>
          <div className="hidden leading-tight lg:block">
            <p className="text-xs font-medium">Espaço da carteira</p>
            <p
              className="max-w-40 truncate font-mono text-[10px] text-muted-foreground"
              title={address}
            >
              {address}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Desconectar carteira"
            title="Desconectar carteira"
            onClick={() => {
              useIcl.getState().clearWalletHistory();
              useWallet.getState().disconnect();
            }}
          >
            <Unplug />
          </Button>
        </div>
      </div>
    </header>
  );
}
