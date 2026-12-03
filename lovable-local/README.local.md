# Dashboard — execução local

Esta versão usa a carteira Cardano CIP-30 para selecionar o espaço de trabalho local, sem assinatura de login. Os arquivos, hashes e histórico ficam no IndexedDB do navegador, separados pelo endereço conectado. A API Python é usada para preparar transações Preview e consultar os metadados on-chain; a assinatura e o envio são aprovados pela carteira.

## Iniciar

Os comandos abaixo partem da raiz clonada do repositório — a pasta que contém `README.md`, `ledger/` e `lovable-local/`. Confirme sua localização com `pwd` e `ls`. Entre no repositório pelo caminho escolhido no clone; não use um caminho fixo de outra máquina.

No primeiro terminal, a partir da raiz do repositório:

```bash
cd lovable-local
bun install --frozen-lockfile
bun run dev -- --host localhost --port 3000 --strictPort
```

Abra outro terminal na mesma raiz clonada (navegue para o caminho usado no clone e confirme com `pwd` e `ls`). Então inicie a API:

```bash
source .venv/bin/activate
python -m ledger.api
```

Para abrir a aplicação, a API local e a dashboard podem iniciar sem Blockfrost. Importação, hash e comparação locais continuam disponíveis. Para registrar ou verificar transações na Cardano, o `.env` da raiz precisa ter `BLOCKFROST_PROJECT_ID` de um projeto Preview e a carteira CIP-30 precisa estar na rede Preview com tADA para taxas. Copie `lovable-local/.env.example` para `lovable-local/.env.local`, se necessário, e mantenha `VITE_LEDGER_API_BASE_URL=http://127.0.0.1:8000`. Abra [http://localhost:3000](http://localhost:3000) no navegador em que a carteira CIP-30 está instalada.

Inicie o Vite uma vez. Se aparecer **Port 3000 is already in use**, a dashboard já está rodando. Use a aba existente e atualize a página. Para reiniciar, pressione `Ctrl+C` no terminal que mantém o Vite ativo e execute o comando novamente.

## Demonstrar V1 → V2

1. Na tela inicial, selecione Lace e clique em **Conectar e abrir dashboard**. Aprove a conexão na extensão; não será solicitada assinatura.
2. Clique em **Enviar topologia** e selecione `DRAWIO/v1.drawio` dentro da pasta clonada.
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

Na raiz clonada, entre na pasta da dashboard e execute:

```bash
cd lovable-local
bunx tsc --noEmit
bun run test
bun run build
```

Se `bun run dev` responder `Script not found "dev"`, o terminal provavelmente não está em `lovable-local`. Volte à raiz clonada, execute `cd lovable-local`, confirme com `pwd` e rode o comando novamente. Se `cd lovable-local` falhar, confirme primeiro que o clone foi concluído e que você está na raiz que contém essa pasta.

## Antes de hospedar

Esta versão é adequada para demonstração local na Cardano Preview. Antes de hospedar como serviço compartilhado, implemente autenticação no servidor, armazenamento persistente, HTTPS e controles de abuso. Não use esta configuração local para diagramas confidenciais.
