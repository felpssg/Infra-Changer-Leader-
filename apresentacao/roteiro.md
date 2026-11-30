# Roteiro de apresentação — 4 minutos

## 1. Problema e objetivo — 30 s

“Uma topologia de infraestrutura muda ao longo do tempo. Precisamos identificar
quem autorizou cada versão, preservar o arquivo enviado e visualizar diferenças
entre elas.”

## 2. Dashboard sem sessão — 30 s

Abra `http://localhost:3000`. Mostre que a dashboard não exibe histórico antes
do login. Explique que o endereço da carteira identifica o espaço de versões.

## 3. Login por carteira — 40 s

Escolha Lace ou outra carteira CIP-30 em Cardano Preview e clique em
**Conectar e abrir dashboard**. Aprove a conexão da extensão. O endereço
seleciona o espaço local de trabalho.

## 4. Enviar e assinar V1 — 50 s

Abra **Topologias → Importar topologia**. Envie `DRAWIO/v1.drawio` ou o
arquivo [JSON V1](../samples/topologia-lab-v1.json). Confira os equipamentos,
conexões, página e SHA-256 original. Na Lace, confira a taxa e aprove a
transação Preview; mostre o Tx ID e a confirmação consultada via Blockfrost.

## 5. Enviar e comparar V2 — 60 s

Envie a cópia editada de Draw.io ou o [JSON V2](../samples/topologia-lab-v2.json).
Revise o relatório antes de publicar a V2. Após a confirmação, mostre a
comparação V1 → V2 e os equipamentos/conexões adicionados, removidos ou alterados.

## 6. Isolamento e limites — 30 s

Desconecte. Ao entrar com outro endereço, o histórico local não deve aparecer.
Qualquer pessoa pode consultar na Preview o hash e os metadados publicados;
isso não comprova que o desenho corresponde à infraestrutura física real.

## Resultado esperado

- Primeira abertura: apenas a tela de entrada por carteira.
- Após login: histórico da carteira autenticada.
- V1: hash original publicado em transação Cardano Preview aprovada na carteira.
- V2: novo hash publicado e comparação visual/estrutural com a V1.
- Outra carteira: histórico separado.

