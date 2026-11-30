import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Field, PageHeader, Panel } from "@/components/icl/status";
import { LedgerStatusBadge } from "@/components/icl/ledger-public";

export const Route = createFileRoute("/configuracoes")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Configurações — Infrastructure Change Ledger" },
      {
        name: "description",
        content: "Rede blockchain, armazenamento local e diagnóstico das integrações.",
      },
      { property: "og:title", content: "Configurações — ICL" },
      { property: "og:description", content: "Diagnóstico das integrações da PoC." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administração"
        title="Configurações"
        description="Chaves de API ficam somente no servidor. Nenhuma credencial secreta é enviada ao navegador."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Rede blockchain">
          <dl className="space-y-3">
            <Field label="Rede selecionada">
              <Badge variant="warning">Cardano Preview</Badge>
            </Field>
            <Field label="Mainnet">Desativada nesta PoC</Field>
            <Field label="API ICTL (pública)">
              <LedgerStatusBadge />
            </Field>
            <Field label="Uso da rede">
              A API prepara transações e consulta evidências; a carteira assina e envia
            </Field>
          </dl>
        </Panel>
        <Panel title="Carteira e publicação">
          <dl className="space-y-3">
            <Field label="Entrada">Conexão CIP-30, sem assinatura de login</Field>
            <Field label="Publicação on-chain">
              <Badge variant="success">Ativa na Cardano Preview</Badge>
            </Field>
          </dl>
        </Panel>
        <Panel title="Armazenamento">
          <dl className="space-y-3">
            <Field label="Histórico">
              IndexedDB do navegador, separado pelo endereço da carteira
            </Field>
            <Field label="Arquivos originais">
              Guardados localmente neste navegador; não são cifrados
            </Field>
            <Field label="Sincronização">
              Desativada; cada navegador mantém seu próprio histórico
            </Field>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
