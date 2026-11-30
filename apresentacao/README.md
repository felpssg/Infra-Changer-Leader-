# Pacote da PoC

Este diretório organiza o material para demonstrar o fluxo atual sem depender
de créditos do Lovable. A aplicação local usa a API do projeto e uma carteira
Cardano CIP-30 configurada para testnet.

## Arquivos para a apresentação

- [Roteiro de apresentação](roteiro.md): fala curta com ordem das telas e
  resultado esperado.
- [Manual operacional](../tools/manual_uso.html): instruções para preparar,
  iniciar e testar a aplicação. Também permite imprimir ou salvar em PDF.
- [Topologia Draw.io V1](../DRAWIO/v1.drawio) e [V2](../DRAWIO/v2.drawio): arquivos de demonstração para
  importar e editar no diagrams.net.
- [JSON V1](../samples/topologia-lab-v1.json) e [JSON V2](../samples/topologia-lab-v2.json):
  par pequeno e reproduzível para demonstrar a comparação.
- [Dashboard local](../lovable-local/README.local.md): comandos para iniciar
  a API e a exportação local do Lovable.

## Preparação recomendada

1. Inicie a API e o dashboard seguindo o manual.
2. Abra `http://localhost:3000` no mesmo navegador em que a extensão da
   carteira está instalada.
3. Use uma carteira com fundos de teste em Cardano Preview. Cada publicação
   abre uma transação com taxa e saída para revisão na Lace.
4. Para repetir a demonstração com o mesmo endereço, continue a numeração das
   versões já existentes. Para mostrar o estado inicial vazio, use outro
   endereço de teste ou limpe os dados de demonstração conscientemente.

O arquivo original fica no navegador. Apenas o hash, a versão, o horário e o
vínculo com a versão anterior são publicados em metadados Cardano Preview. O
JSON normalizado serve para visualizar e comparar.

