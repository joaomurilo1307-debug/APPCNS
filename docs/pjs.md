# Aba PJs (prestadores PJ, so' o DP)

Tela **PJs** (`/pjs`, menu "PJs (Custo de Pessoal)") onde o DP cadastra, mes a mes, os prestadores PJ: **nome da pessoa, fornecedor, valor do mes e centro de custo**. O valor cai no centro de custo indicado e aparece em **Custo de pessoal** (visao geral, detalhe do centro e aba "Custo de pessoal" do contrato), em quadro proprio "Prestadores PJ".

## O que e' e o que nao e'

- "PJ da sede" = pessoa da empresa que recebe fora do CLT (nada a ver com os servicos de terceiros PJ dos contratos). O PJ **nao vem do Senior**: e' dado digitado (ou da planilha mensal do DP) e muda de mes a mes (reajuste, desconto, distrato). Por isso a tela e' editavel pelo DP. A folha CLT segue vindo do Senior (HCM/ERP), fechada mes a mes.
- **Nao entra no Ao vivo** nem no Custo por Centro de Custo. Tambem **nao entra nos totais da folha CLT** (regra do Rito): o quadro mostra a folha CLT, o PJ e o "Total com PJ" em linhas separadas.
- **Conta uma vez so' no Resultado Operacional** (pedido do Joao, 16/12/2026): o custo do PJ entra em **Pessoal**, no centro do DP, e a **nota dele no Senior** (contas de honorario, Servicos Terceiros PJ e PF, que o Custo por Centro de Custo continua mostrando) **sai de Custos** nesse resultado. Detalhe abaixo.
- Sem PJ cadastrado no mes, nenhum quadro de PJ aparece e as telas ficam como estavam.
- Meses mostrados no Custo de pessoal = meses com folha CLT carregada. PJ de mes ainda sem folha aparece so' na aba PJs.

## Pessoas definidas e a mescla (nao contar duas vezes)

- O PJ costuma emitir nota no nome da empresa (nao no dele), entao so' o nome nao basta para achar a nota no Senior. Em **"Pessoas e fornecedor no Senior"** (aba PJs) o DP liga cada pessoa ao **codigo do fornecedor no Senior** (`E095FOR.CODFOR`; uma pessoa pode ter mais de um). Um fornecedor so' pode ser de uma pessoa. Nunca se adivinha por nome: sem ligacao, nada sai de Custos (a tela avisa "sem fornecedor ligado").
- Regra (`src/lib/pjs/mesclar.ts`): a nota sai de Custos quando (1) e' de uma conta de honorario (Servicos Terceiros PJ **84** ou PF **83**, e os espelhos "R - ..." delas; o criterio e' o fornecedor, a pessoa pode ter sido lancada como PF), (2) o fornecedor esta ligado a uma pessoa **ativa** e (3) a competencia da nota cai entre o **primeiro e o ultimo mes lancado pelo DP** para essa pessoa. A nota sai inteira (todas as baixas), na base de pagamento e na de competencia. Fora dessa faixa a nota continua em Custos (nao ha lancamento do DP ali, entao nada conta duas vezes). Outras contas do mesmo fornecedor (reembolsos, por exemplo) nao saem.
- O ajuste so' vale no **Resultado Operacional** (e na aba Resultado do contrato) e so' para quem tem o modulo `custo_pessoal`; os demais veem Custos como antes. O Custo por Centro de Custo, o Ao vivo e a conferencia com o Rito nao mudam.
- Conferencia: `GET /api/senior/pj/pessoas` (chave `x-sync-key`) devolve so' contagens (pessoas, ligadas, lancamentos sem ligacao) e quanto sai de Custos por mes.

## Acesso

- Modulo **exclusivo** `pjs_cadastro` (grupo "Custo de pessoal"): nem ADMIN entra sem a liberacao gravada em Usuarios > Acesso. Nivel **Editar** inclui, corrige, remove e copia; **Ver** so' consulta.
- No Custo de pessoal, o PJ aparece para quem tem o modulo exclusivo `custo_pessoal` (mesma regra da folha). Abrir o PJ de um centro fica na auditoria (`custo_pessoal.ver_pj`).
- Nenhum nome, valor, e-mail ou codigo de fornecedor fica no codigo: os dados ficam no banco (`PjCustoMes` e `PjPessoa`). O repositorio e' publico.

## Rotas

- `GET/POST /api/pjs` (lista com centros e pessoas definidas; inclui lancamento) · `PATCH/DELETE /api/pjs/[id]` · `POST /api/pjs/copiar` (`{de, para}`: copia o mes anterior para um mes vazio; nao copia valor zero).
- `POST /api/pjs/pessoas` (nivel Editar): cria ou corrige uma pessoa definida (`nome`, `razaoSocial`, `codFors`, `ativo`); 409 se um fornecedor ja for de outra pessoa.
- `GET /api/custo-pessoal/pj?ccu=&mes=` (quem sao os PJ do centro, para a tela Custo de pessoal) e o campo `pj` em `GET /api/custo-pessoal` (soma por centro e mes).
- `GET /api/resultado-operacional`: com o modulo `custo_pessoal`, o PJ entra em `pessoal` e vem `notasPj` (o que o navegador tira de Custos).
- `POST/GET /api/senior/pj/carga` (chave `x-sync-key`): carga inicial a partir das planilhas do DP. Recusa mes que ja tem lancamentos (409, a menos que `substituir: true`) e confere a soma de cada mes com o "TOTAL GERAL DA FOLHA PJ" da planilha (`totais`).
- `POST/GET /api/senior/pj/pessoas` (chave `x-sync-key`): carga das pessoas definidas (cria ou corrige; nao apaga) e conferencia por contagem.
- Auditoria (`pj.criar`, `pj.editar`, `pj.remover`, `pj.copiar_mes`, `pj.carga`, `pj.pessoa.criar`, `pj.pessoa.editar`, `pj.pessoas.carga`): quem, quando, mes, centro e nomes dos campos; nunca nome, valor nem codigo.

## Codigo

- `src/lib/pjs/pjs.ts` (validacao, leitura de valor, soma por centro e mes; puro), `src/lib/pjs/mesclar.ts` (pessoas definidas, quais notas saem de Custos e como tirar; puro), `src/lib/pjs/mesclarServidor.ts` (le o banco e chama a regra), `src/lib/pjs/tela.ts`, `src/components/pjs/PjsView.tsx`, `src/components/custoPessoal/PjNoCustoPessoal.tsx`.
- Testes: `tests/pjs.test.ts` (valor, validacao, soma, lista vazia, modulo exclusivo) e `tests/pjs-mesclar.test.ts` (pessoas, regra das notas, tirar do custo, Resultado sem contar em dobro). Dados inventados.

## Rollback

Reverter o PR. As tabelas `PjCustoMes` e `PjPessoa` podem ficar (nada a le depois do rollback); os dados ficam guardados. Sem a mescla o Resultado volta a contar o PJ so' pela nota do Senior.
