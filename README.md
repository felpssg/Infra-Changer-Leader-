# Infrastructure Change & Topology Ledger

**Autor:** Felipe dos Santos Gomes  
**Disciplina:** Projetos Transversais I — 2º semestre de 2026

PoC para registrar e comparar versões de topologias de infraestrutura. A aplicação recebe arquivos Draw.io (`.drawio`) ou JSON, calcula SHA-256 sobre os bytes originais, normaliza o diagrama para visualização e mostra as diferenças entre versões. Com uma carteira Cardano CIP-30 na rede Preview, o usuário pode aprovar uma transação que publica o hash e os identificadores da versão em metadados Cardano. A página de verificação compara o arquivo com o hash recuperado da transação confirmada.

O arquivo e a topologia permanecem no IndexedDB do navegador. A blockchain recebe somente hash, identificador de versão, data e vínculo com a versão anterior. Esta versão não sincroniza arquivos entre dispositivos e não comprova que um desenho representa a infraestrutura implantada.

## Funcionalidades

- Conexão com carteira Cardano CIP-30 para selecionar o espaço de trabalho local.
- Importação de arquivos Draw.io e JSON de até 2 MB, com visualização e normalização.
- Hash SHA-256 calculado sobre os bytes exatos do arquivo original.
- Comparação de versões: equipamentos, conexões e alterações estruturais.
- Criação e assinatura de transação na Cardano Preview pela carteira, sem enviar a chave privada ao servidor.
- Consulta dos metadados via Blockfrost Preview e verificação independente do hash.
- Link público para conferir a transação no CardanoScan Preview.

## Requisitos testados

Esta entrega foi preparada e testada em **Zorin OS 18.1**, com **Python 3.12.3**, **Bun 1.4.2** e **Node.js 24.22.0**. O projeto também deve funcionar em distribuições Linux recentes com esses runtimes.

Ferramentas e serviços necessários para o fluxo completo:

- Git para clonar o repositório.
- Python 3.12 e `venv` para a API e os testes Python.
- Bun para instalar, testar e executar a dashboard React/Vite.
- Navegador Chromium ou Brave com carteira CIP-30, como Lace, configurada para Cardano Preview.
- Chave de projeto da API Blockfrost na rede Preview, configurada apenas no backend.
- diagrams.net (Draw.io) para editar os arquivos de topologia.

Arquivos principais:

- `ledger/api.py`: API FastAPI, montagem de transação não assinada e consulta pública da transação.
- `lovable-local/`: dashboard React/Vite e integração com carteira.
- `tests/`: testes da API, autenticação, hash, metadados, armazenamento e importação.
- `DRAWIO/`: topologias de demonstração V1 e V2.
- `samples/`: topologias JSON de exemplo.
- `tools/manual_uso.html`: manual rápido para a demonstração.

## Clonar o projeto

No Linux, em um terminal:

```bash
git clone https://github.com/felpssg/Infra-Changer-Leader-
cd Infra-Changer-Leader-
```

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

## Configurar a API

Na raiz, copie o exemplo e configure sua chave de projeto Blockfrost Preview:

```bash
cp .env.example .env
```

Edite `.env` localmente e defina `BLOCKFROST_PROJECT_ID`. Não coloque frases-semente, chaves privadas ou credenciais no GitHub. A frase de recuperação não é necessária para o fluxo da dashboard: a assinatura da transação acontece na carteira.

Na dashboard, `lovable-local/.env.example` já define o endereço da API local. Se necessário, copie para `lovable-local/.env.local`:

```bash
cp lovable-local/.env.example lovable-local/.env.local
```

O `.env.local` não deve ser publicado. A API permite, por padrão, o acesso local da dashboard em `http://localhost:3000` e `http://localhost:5173`.

## Executar a aplicação

Abra dois terminais na raiz clonada do projeto.

**Terminal 1 — API Python:**

```bash
cd Infra-Changer-Leader-
source .venv/bin/activate
python -m ledger.api
```

A API fica disponível em `http://127.0.0.1:8000`. Confira a inicialização em outro terminal:

```bash
curl http://127.0.0.1:8000/health
```

Resultado esperado, se `AUTHORIZED_WALLET_ADDRESSES` estiver vazio:

```json
{"status":"ok","network":"Cardano Preview","authorized_wallets":0}
```

**Terminal 2 — dashboard:**

```bash
cd Infra-Changer-Leader-/lovable-local
bun run dev -- --host localhost --port 3000 --strictPort
```

Abra `http://localhost:3000` no navegador com a carteira CIP-30 instalada. Conecte a carteira na rede Preview, envie `DRAWIO/v1.drawio` e clique em **Registrar na Cardano**. Confira a rede e a taxa na Lace antes de aprovar. Repita o fluxo com `DRAWIO/v2.drawio` para comparar as versões. A verificação deve usar o mesmo arquivo original registrado; qualquer mudança nos bytes gera `MISMATCH`.

Cada transação exige saldo Preview suficiente para a taxa da rede. O endereço de testnet e a rede Preview são obrigatórios; Mainnet não é usada nesta PoC.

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

`.env`, `.venv`, `node_modules`, arquivos privados de `data/private/`, o índice de trabalho `data/registry.json`, builds e caches estão excluídos do Git por `.gitignore`. A aplicação cria seus dados locais conforme necessário. Os arquivos Draw.io de demonstração e os testes automatizados permanecem no repositório.

## Limites da PoC

A publicação e a consulta usam **Cardano Preview**, não Mainnet. O rótulo de metadados `2222` é experimental. A conexão da carteira seleciona um espaço local no navegador, mas ainda não fornece autenticação organizacional no servidor. Para hospedagem compartilhada, será necessário implementar autenticação e autorização no backend, armazenamento persistente cifrado, HTTPS, backups e controles de abuso. Consulte [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md).
