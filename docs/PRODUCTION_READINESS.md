# Preparação para produção

A dashboard atual está em uma nova etapa de PoC local. O fluxo de conectar, importar, calcular hashes e comparar versões pode ser demonstrado no navegador, mas os dados ainda não são compartilhados entre usuários ou dispositivos.

## O que funciona localmente

- Conexão CIP-30 com Lace e seleção do espaço pelo endereço da carteira.
- Importação de Draw.io/JSON até 2 MB e normalização de páginas para visualização.
- SHA-256 calculado sobre os bytes originais do arquivo.
- Histórico local no IndexedDB e comparação visual/estrutural entre versões.
- API Python e endpoints de ledger mantidos para as rotas legadas de evidência pública.

## Limites da versão atual

- A conexão CIP-30 é controlada pelo cliente. O backend não valida identidade ou permissões nesta versão da dashboard.
- IndexedDB guarda os originais sem cifragem e fica restrito ao perfil local do navegador.
- Os arquivos continuam locais ao navegador; não há sincronização, recuperação de dados ou controle de membros da organização.
- A publicação on-chain opera na Cardano Preview via Blockfrost e carteira CIP-30. O backend monta a transação, mas a chave privada permanece na carteira; assinatura e envio dependem de aprovação na Lace.
- Os hashes detectam alterações nos bytes; não provam que o diagrama corresponde à infraestrutura implantada.

## Antes de hospedar para outras pessoas

1. Implementar autenticação validada no servidor por assinatura de desafio da carteira ou provedor de identidade equivalente.
2. Definir organizações, membros, papéis e isolamento de dados no backend. Não confiar somente no endereço enviado pelo navegador.
3. Migrar os arquivos do IndexedDB para armazenamento persistente compartilhado, com cifragem em repouso, backups, recuperação e retenção definida.
4. Servir site e API por HTTPS, restringir CORS aos domínios publicados e gerenciar segredos no servidor.
5. Adicionar limites de upload, rate limiting, monitoramento, logs de auditoria e resposta a incidentes.
6. Fixar a rede e a política de custos para produção. O identificador CIP-30 de testnet não diferencia sozinho Preview de Preprod; esta PoC usa Blockfrost Preview explicitamente.
7. Antes de prometer evidência em produção, registrar um label CIP-10 próprio ou migrar o metadado experimental 2222, definir retenção e indexação e repetir a verificação em um backend hospedado.

O fluxo local pode ser hospedado apenas como demonstração pública com dados de exemplo, deixando explícito que cada navegador mantém seu próprio histórico e que a conexão da carteira ainda não protege um backend compartilhado.
