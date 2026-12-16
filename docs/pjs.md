# Aba PJs (prestadores PJ, so' o DP)

Tela **PJs** (`/pjs`, menu "PJs (Custo de Pessoal)") onde o DP cadastra, mes a mes, os prestadores PJ: **nome da pessoa, fornecedor, valor do mes e centro de custo**. O valor cai no centro de custo indicado e aparece em **Custo de pessoal** (visao geral, detalhe do centro e aba "Custo de pessoal" do contrato), em quadro proprio "Prestadores PJ".

## O que e' e o que nao e'

- O PJ **nao vem do Senior**: e' dado digitado (ou da planilha mensal do DP) e muda de mes a mes (reajuste, desconto, distrato). Por isso a tela e' editavel pelo DP. A folha CLT segue vindo do Senior (HCM/ERP), fechada mes a mes.
- **Nao entra no Ao vivo** nem no Custo por Centro de Custo. Tambem **nao entra nos totais da folha CLT** (regra do Rito) nem no Resultado Operacional: o quadro mostra a folha CLT, o PJ e o "Total com PJ" em linhas separadas.
- O mesmo gasto tambem aparece em **Servicos Terceiros PJ** (contas do Senior) no Custo por Centro de Custo. Nao some os dois.
- Sem PJ cadastrado no mes, nenhum quadro de PJ aparece e as telas ficam como estavam.
- Meses mostrados no Custo de pessoal = meses com folha CLT carregada. PJ de mes ainda sem folha aparece so' na aba PJs.

## Acesso

- Modulo **exclusivo** `pjs_cadastro` (grupo "Custo de pessoal"): nem ADMIN entra sem a liberacao gravada em Usuarios > Acesso. Nivel **Editar** inclui, corrige, remove e copia; **Ver** so' consulta.
- No Custo de pessoal, o PJ aparece para quem tem o modulo exclusivo `custo_pessoal` (mesma regra da folha). Abrir o PJ de um centro fica na auditoria (`custo_pessoal.ver_pj`).
- Nenhum nome, valor ou e-mail fica no codigo: os dados ficam no banco (tabela `PjCustoMes`). O repositorio e' publico.

## Rotas

- `GET/POST /api/pjs` (lista com centros; inclui lancamento) · `PATCH/DELETE /api/pjs/[id]` · `POST /api/pjs/copiar` (`{de, para}`: copia o mes anterior para um mes vazio; nao copia valor zero).
- `GET /api/custo-pessoal/pj?ccu=&mes=` (quem sao os PJ do centro, para a tela Custo de pessoal) e o campo `pj` em `GET /api/custo-pessoal` (soma por centro e mes).
- `POST/GET /api/senior/pj/carga` (chave `x-sync-key`): carga inicial a partir das planilhas do DP. Recusa mes que ja tem lancamentos (409, a menos que `substituir: true`) e confere a soma de cada mes com o "TOTAL GERAL DA FOLHA PJ" da planilha (`totais`).
- Auditoria (`pj.criar`, `pj.editar`, `pj.remover`, `pj.copiar_mes`, `pj.carga`): quem, quando, mes, centro e nomes dos campos; nunca nome nem valor.

## Codigo

- `src/lib/pjs/pjs.ts` (validacao, leitura de valor, soma por centro e mes; puro), `src/lib/pjs/tela.ts`, `src/components/pjs/PjsView.tsx`, `src/components/custoPessoal/PjNoCustoPessoal.tsx`.
- Testes: `tests/pjs.test.ts` (valor, validacao, soma, lista vazia, modulo exclusivo).

## Rollback

Reverter o PR. A tabela `PjCustoMes` pode ficar (nada a le); os dados ficam guardados.
