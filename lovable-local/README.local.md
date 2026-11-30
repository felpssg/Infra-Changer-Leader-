# Dashboard — execução local

Esta versão usa a carteira Cardano CIP-30 para selecionar o espaço de trabalho local, sem assinatura de login. Os arquivos, hashes e histórico ficam no IndexedDB do navegador, separados pelo endereço conectado. A API Python é usada para preparar transações Preview e consultar os metadados on-chain; a assinatura e o envio são aprovados pela carteira.

## Iniciar

Na raiz do projeto:

```bash
cd ~/PROJETOBLOCK/lovable-local
bun install --frozen-lockfile
bun run dev -- --host localhost --port 3000 --strictPort
```

Em outro terminal, na raiz do projeto, inicie a API:

```bash
cd ~/PROJETOBLOCK
source .venv/bin/activate
python -m ledger.api
```

O arquivo `.env` precisa ter `BLOCKFROST_PROJECT_ID` da rede Preview. Copie `.env.example` para `.env.local` na pasta `lovable-local`, se ainda não existir, e mantenha `VITE_LEDGER_API_BASE_URL=http://127.0.0.1:8000`. Abra [http://localhost:3000](http://localhost:3000) no navegador em que a carteira CIP-30 está instalada. Mantenha a carteira desbloqueada e selecione Cardano Preview.

Inicie o Vite uma vez. Se aparecer **Port 3000 is already in use**, a dashboard já está rodando. Use a aba existente e atualize a página. Para reiniciar, pressione `Ctrl+C` no terminal que mantém o Vite ativo e execute o comando novamente.

## Demonstrar V1 → V2

1. Na tela inicial, selecione Lace e clique em **Conectar e abrir dashboard**. Aprove a conexão na extensão; não será solicitada assinatura.
2. Clique em **Enviar topologia** e selecione `~/PROJETOBLOCK/DRAWIO/v1.drawio`.
3. Escolha uma página válida, confira o SHA-256 e a comparação; clique **Registrar na Cardano**.
4. Na Lace, confira rede, taxa e transação, e aprove a assinatura/envio. A dashboard consultará a Blockfrost até ver a confirmação em bloco.
5. Edite o arquivo no diagrams.net e salve a V2 com outro nome. Envie, revise as mudanças e aprove a transação da V2 para abrir a comparação V1 → V2.

Arquivos Draw.io e JSON são aceitos até 2 MB. O hash é calculado sobre os bytes originais; a comparação visual usa a topologia normalizada.

## Onde ficam os dados

- O original, a topologia normalizada, as versões e os hashes ficam no IndexedDB do navegador, separados por endereço Cardano.
- O espaço é selecionado pelo endereço da carteira. Desconectar limpa o estado da tela, mas mantém os dados locais para a próxima conexão com o mesmo endereço.
- Os arquivos e a topologia não são enviados ao servidor. A Cardano recebe apenas o hash SHA-256 e metadados da versão, depois da aprovação da Lace.
- Limpar os dados do site no navegador apaga o histórico local. Exporte os arquivos importantes e mantenha cópias de segurança.

## Verificar o build e os testes

```bash
cd ~/PROJETOBLOCK/lovable-local
bunx tsc --noEmit
bun run test
bun run build
```

## Antes de hospedar

Esta versão é adequada para demonstração local na Cardano Preview. Antes de hospedar como serviço compartilhado, implemente autenticação no servidor, armazenamento persistente, HTTPS e controles de abuso. Não use esta configuração local para diagramas confidenciais.
