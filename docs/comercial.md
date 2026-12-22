# Comercial: propostas e documentos externos dos contratos

Modulo **restrito** (`comercial`, grupo Gestao): entra o ADMIN e quem receber a liberacao em Usuarios > Acesso. Ninguem mais ve o menu nem a API.

## O que e'
Acompanhamento das propostas comerciais e da lista de documentos externos dos contratos (contrato inicial e aditivos), no lugar de duas planilhas:

- **Visao geral**: indicadores da proposta por ano (mesma regra do indicador FOR 7.0.28: valor ganho / valor apresentado, onde apresentado = SIM + NAO + EM ANDAMENTO + CANCELADO + SUSPENSO; meta de 12%), por mes, setor, responsavel e motivo; propostas em aberto; contratos vigentes e proximos vencimentos.
- **Propostas**: lista com filtros; abrir uma proposta mostra o acompanhamento mes a mes e o historico de alteracoes; criar e corrigir (nao ha exclusao).
- **Contratos**: um contrato e' a *identificacao* do documento; esta vigente se algum documento dele ainda esta dentro da vigencia. A situacao (vigente, vence em ate 30 dias, finalizado) e' calculada **na hora**, nunca gravada.
- **Importar planilhas** (so' ADMIN): carga inicial das duas planilhas.
- **Rito de Gestao** (so' leitura): o bloco "Faturamento por ano de origem do contrato", na aba Comercial do Rito, le a lista de contratos (identificacao, contrato inicial e aditivos, emissao e vigencia) para dar o ano de assinatura e o prazo de cada contrato. Nada e' gravado aqui; ver `docs/rito-de-gestao.md`.

## Carga inicial
1. Escolher o arquivo e **Conferir** (nao grava): mostra linhas lidas, avisos e, por ano e status, quantidade e valor (para bater com a planilha).
   O ano de cada proposta e' o do numero ("PR 096 2026"); a planilha, porem, apura o ano pelo bloco de linhas, entao: numero com ano impossivel ou 2 anos distante da data de solicitacao vale a data; aditivo ("AD 02", "3o AD") conta no ano em que foi pedido ou, sem data, no ano das linhas ao redor.
2. **Gravar**. O arquivo e' lido como dados; nenhuma macro e' executada. O cabecalho e' achado pelo texto das colunas, nao pela posicao.
3. Recarga so' com "Substituir" e **so' se ninguem editou ou criou registros** no modulo; senao a API recusa para nao perder trabalho.

Depois da carga a equipe edita direto no modulo. A planilha deixa de ser a fonte.

## Dados
Tabelas novas `ComercialProposta` e `ComercialContrato` (so' adicionam; o `db push` do deploy nao apaga nada). O numero da proposta **nao e' unico** (a planilha tem numeros repetidos). Cada alteracao grava auditoria (`comercial.*`) com o que mudou; textos longos so' registram que mudaram.

Os dados reais (clientes, valores, contratos) ficam **so' no banco**; o repositorio e' publico e nao leva nenhum deles. Os testes usam dados inventados.

## Rollback
Reverter o commit de merge no `master`, esperar os dois builds e rodar o `update` do projeto no Hostinger. As tabelas ficam no banco (vazias para o resto do sistema); para limpar os dados carregados basta apagar as linhas de `ComercialProposta` e `ComercialContrato`.
