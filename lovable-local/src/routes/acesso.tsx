import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Field, PageHeader, Panel } from "@/components/icl/status";
import { WalletPanel } from "@/components/icl/wallet-control";
import { useWallet } from "@/lib/icl/wallet-store";

export const Route = createFileRoute("/acesso")({
  head: () => ({
    meta: [
      { title: "Governança e acesso — ICL" },
      { name: "description", content: "Identidade da carteira e escopo do espaço local." },
    ],
  }),
  component: AccessPage,
});

function AccessPage() {
  const session = useWallet((state) => state.session);
  const address = session?.address ?? "";
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governança"
        title="Acesso e identidade"
        description="O endereço conectado seleciona o espaço de trabalho local desta organização."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Sessão da carteira">
          <WalletPanel />
        </Panel>
        <Panel title="Escopo do acesso">
          <dl className="space-y-3">
            <Field label="Carteira conectada">
              <span className="break-all font-mono text-xs">{address || "—"}</span>
            </Field>
            <Field label="Provedor">{session?.provider.name ?? "—"}</Field>
            <Field label="Histórico">
              <Badge variant="success">Isolado por carteira</Badge>
            </Field>
            <Field label="Hash por arquivo">SHA-256 calculado sobre os bytes originais</Field>
            <Field label="Armazenamento">IndexedDB deste navegador, separado por endereço</Field>
          </dl>
          <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
            Nesta etapa local, a conexão seleciona o espaço de trabalho no navegador. Para
            compartilhar dados entre computadores após a publicação, será necessário ligar uma
            API/banco com autenticação de servidor.
          </p>
        </Panel>
      </div>
    </div>
  );
}
