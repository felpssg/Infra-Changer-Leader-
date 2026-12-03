# Infrastructure Change & Topology Ledger

**Autor:** Felipe dos Santos Gomes  
**Disciplina:** Projetos Transversais I — 2º semestre de 2026

PoC para registrar e comparar versões de topologias de infraestrutura. A aplicação recebe arquivos Draw.io (`.drawio`) ou JSON, calcula SHA-256 sobre os bytes originais, normaliza o diagrama para visualização e mostra as diferenças entre versões. Com uma carteira Cardano CIP-30 na rede Preview, o usuário pode aprovar uma transação que publica o hash e os identificadores da versão em metadados Cardano. A página de verificação compara o arquivo com o hash recuperado da transação confirmada.

Conectar a carteira abre o espaço de trabalho correspondente naquele navegador. Os arquivos, hashes e histórico ficam no IndexedDB local, separados pelo endereço Cardano. A blockchain recebe somente hash, identificador de versão, data e vínculo com a versão anterior.

## Funcionalidades

- Conexão com carteira Cardano CIP-30 para selecionar o espaço de trabalho local por endereço.
- Importação de arquivos Draw.io e JSON de até 2 MB, com visualização e normalização.
- Hash SHA-256 calculado sobre os bytes exatos do arquivo original.
- Comparação de versões: equipamentos, conexões e alterações estruturais.
- Criação e assinatura de transação na Cardano Preview pela carteira, sem enviar a chave privada ao servidor.
- Armazenamento local no navegador e consulta dos metadados via Blockfrost Preview.
- Verificação independente do hash comparando o arquivo original aos metadados confirmados na Cardano.
- Link público para conferir a transação no CardanoScan Preview.

## Sistemas e versões verificadas

O fluxo de instalação e execução foi verificado em **Zorin OS 18.1 (Linux)** com **Python 3.12.3**, **Bun 1.4.2** e **Node.js 24.22.0**. Linux é o único sistema operacional validado nesta entrega. macOS, Windows nativo e WSL ainda não foram verificados; os comandos abaixo são para Linux. As versões acima são as usadas nos testes, não uma promessa de compatibilidade com qualquer versão.

Ferramentas e serviços necessários para o fluxo completo:

- Git para clonar o repositório.
- Python 3.12 com `venv` para a API e os testes Python.
- Bun 1.4.2 e Node.js 24.22.0 (versões testadas) para instalar, testar e executar a dashboard React/Vite.
- Navegador Chromium ou Brave com carteira CIP-30, como Lace, configurada para Cardano Preview.
- Chave de projeto da API Blockfrost na rede Preview, configurada apenas no backend.
- diagrams.net (Draw.io) para editar os arquivos de topologia.

Arquivos principais:

- `ledger/api.py`: API FastAPI, montagem de transação não assinada e consulta pública da transação.
- `lovable-local/`: dashboard React/Vite e integração com carteira.
- `tests/`: testes da API, hash, metadados, registro e importação.
- `DRAWIO/`: topologias de demonstração V1 e V2.
- `samples/`: topologias JSON de exemplo.
- `tools/manual_uso.html`: manual rápido para a demonstração.

## Clonar o projeto

Escolha uma pasta onde seu usuário possa criar arquivos. Não clone diretamente em `/` ou em uma pasta do sistema. Exemplo usando `~/Projects`:

```bash
mkdir -p ~/Projects
cd ~/Projects
git clone https://github.com/felpssg/Infra-Changer-Leader-
cd Infra-Changer-Leader-
pwd
ls
```

Antes de instalar, confirme que `pwd` termina em `Infra-Changer-Leader-` e que `ls` mostra itens como `ledger`, `lovable-local`, `requirements.txt` e `README.md`. Se `git clone` falhar, corrija a pasta/permissão primeiro; não continue com `cd` ou instalação até existir o clone.

Se preferir outro local gravável, use-o no lugar de `~/Projects`. Os comandos de instalação a seguir partem da raiz do repositório (a pasta que contém `README.md`).

## Instalar dependências

Na pasta raiz do projeto, crie um ambiente virtual e instale as dependências Python listadas em `requirements.txt`:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Instale o Bun se ainda não estiver disponível. No Linux, o instalador requer `unzip`:

```bash
sudo apt install unzip
curl -fsSL https://bun.com/install | bash
export PATH="$HOME/.bun/bin:$PATH"
bun --version
```

Se `bun --version` mostrar uma versão, instale as dependências da dashboard usando o lockfile. Execute cada linha como um comando separado:

```bash
cd lovable-local
bun install --frozen-lockfile
cd ..
```

## Configurar Cardano (opcional para uso local)

É possível iniciar a API e a dashboard, conectar uma carteira, importar arquivos, calcular hashes e comparar versões sem configurar Blockfrost. Para registrar ou consultar transações na Cardano Preview, configure sua própria chave de projeto Blockfrost Preview na API. A carteira CIP-30 também precisa estar na rede Preview e ter tADA para pagar taxas.

Na raiz, copie o exemplo e configure a chave apenas se for usar as funções on-chain:

```bash
cp .env.example .env
```
## É de suma importância que o usuário edite o '.env' com a blockfrost API através do "mv .env env.example" e em seguida retornar para .env através do "mv env.example .env" 

Edite `.env` localmente e defina `BLOCKFROST_PROJECT_ID` com a chave de um projeto Cardano Preview. Sem essa variável, as funções locais continuam disponíveis, mas registro e consulta on-chain não funcionarão. Não coloque `.env`, frases-semente, chaves privadas ou credenciais no GitHub. A frase de recuperação não é necessária: a assinatura da transação acontece na carteira.

Na dashboard, `lovable-local/.env.example` já define o endereço da API local. Se necessário, copie para `lovable-local/.env.local`:

```bash
cp lovable-local/.env.example lovable-local/.env.local
```

O `.env.local` não deve ser publicado. A API permite, por padrão, o acesso local da dashboard em `http://localhost:3000` e `http://localhost:5173`. `CORS_ORIGINS` é opcional e só precisa ser configurada para outra origem.

## Executar a aplicação

Abra dois terminais. **Nos dois**, entre na pasta clonada usando o caminho escolhido durante a clonagem. Por exemplo, se seguiu o exemplo `~/Projects`:

```bash
cd ~/Projects/Infra-Changer-Leader-
pwd
```

Confirme que `pwd` aponta para a raiz clonada (ela deve conter `ledger`, `lovable-local` e `requirements.txt`). Mantenha o primeiro terminal nessa raiz para iniciar a API. No segundo terminal, faça a mesma confirmação e depois entre em `lovable-local` para iniciar a dashboard. Se clonou em outro local, ajuste o caminho.

**Terminal 1 — API Python:**

```bash
source .venv/bin/activate
python -m ledger.api
```

A API fica disponível em `http://127.0.0.1:8000`. Confira a inicialização em outro terminal:

```bash
curl http://127.0.0.1:8000/health
```

Resultado esperado:

```json
{"status":"ok","network":"Cardano Preview"}
```

**Terminal 2 — dashboard:**

```bash
cd lovable-local
bun run dev -- --host localhost --port 3000 --strictPort
```

Abra `http://localhost:3000` no navegador com a carteira CIP-30 instalada. Conecte a carteira na rede Preview, envie `DRAWIO/v1.drawio` e clique em **Registrar na Cardano**. Confira a rede e a taxa na Lace antes de aprovar. Repita o fluxo com `DRAWIO/v2.drawio` para comparar as versões. A verificação deve usar o mesmo arquivo original registrado; qualquer mudança nos bytes gera `MISMATCH`.

**Cada transação exige saldo Preview suficiente para a taxa da rede. O endereço de testnet e a rede Preview são obrigatórios; Mainnet não é usada nesta PoC.**

## Solução de problemas

- **`git clone`: Permissão negada** — clone em uma pasta gravável do seu usuário, por exemplo: `mkdir -p ~/Projects && cd ~/Projects`, e então repita o `git clone`. Não use `sudo` para clonar dentro de pastas do sistema.
- **`cd lovable-local`: arquivo ou diretório inexistente** — confirme que o clone terminou sem erro e que você está na raiz do repositório com `pwd` e `ls`. Se `ls` não mostrar `lovable-local`, volte à pasta onde clonou e entre no diretório correto.
- **`bun run dev`: `Script not found "dev"`** — o comando foi executado fora de `lovable-local`. A partir da raiz do repositório, rode `cd lovable-local`, confirme com `pwd` e execute `bun run dev -- --host localhost --port 3000 --strictPort`.
- **A página abre, mas registro/consulta Cardano falha** — confira `BLOCKFROST_PROJECT_ID` no `.env` da raiz, use uma chave de projeto Preview, conecte uma carteira CIP-30 na rede Preview e verifique se ela tem tADA para a taxa.

## Testes e verificações

Na raiz do projeto, com o ambiente virtual ativo:

```bash
python -m pytest -q
```

Na pasta `lovable-local`:

```bash
bun run test
bunx tsc --noEmit
bun run build
```

## Arquivos e dados locais

`.env`, `.venv`, `node_modules`, índices locais, builds e caches estão excluídos do Git por `.gitignore`. O histórico local fica no armazenamento do navegador e não é incluído no repositório. Os arquivos Draw.io de demonstração e os testes automatizados permanecem no repositório.

## Limites da PoC

A publicação e a consulta usam **Cardano Preview**, não Mainnet. O rótulo de metadados `2222` é experimental. O histórico fica no perfil local do navegador: não é sincronizado entre computadores nem autenticado por um backend. Antes de oferecer espaços compartilhados, implemente autenticação e autorização de servidor, armazenamento persistente, proteção dos diagramas, HTTPS e controles de abuso. Consulte [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md).
