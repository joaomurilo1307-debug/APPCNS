# Resultado Operacional

Tela **Resultado Operacional** (`/resultado-operacional`, menu "Resultado Operacional") e aba **Resultado** de cada contrato (`/contratos/<ccu>?aba=resultado`, a última aba). Mostra quanto a empresa, cada área e cada contrato ganham: **receita − custos**, mês a mês, com os mesmos motores das telas de Receita e Medição e de Custo por Centro de Custo. Nada é digitado.

## A conta

| Linha | O que é | De onde vem |
|---|---|---|
| Receita bruta | medição faturada em NF + notas de débito + medido ainda sem nota | Receita e Medição (`conciliacao.ts`), pelos pedidos do contrato |
| (−) Retenções | impostos retidos pelo cliente nas notas (PIS, COFINS, CSLL, IRRF, ISS…): NF bruta − NF líquida; ND não tem | mesma conciliação (`retencoes`) |
| = Receita líquida | | |
| (−) Custos | custo realizado do CC no Senior (baixas 90550 + 90558; sem as contas de folha, de imposto retido — PCC, IRRF retido e ISSQN — e de antecipação de lucros). **Inclui os impostos que a empresa paga** (PIS, COFINS, IRPJ, CSLL, IPTU, taxas), que a tela mostra em linha própria e divide entre os contratos (abaixo) | Custo por Centro de Custo (`/api/custos-conta`, mesmos filtros e base pagamento/competência) |
| (−) Custo de pessoal | folha CLT + encargos + provisões (+ pró-labore da diretoria) **+ PJ da sede** (lançados pelo DP na aba PJs, no centro que o DP indicou); o custo dos **núcleos ADM** fica **dividido entre os contratos** (rateio ADM, abaixo) | `CustoPessoalMes` e `PjCustoMes`, **só com o módulo restrito `custo_pessoal`** |
| = **Resultado operacional** | margem = resultado ÷ receita considerada | |

- **PJ da sede conta uma vez só** (pedido do João, 16/12/2026). O custo do PJ entra em Pessoal, no centro de custo do DP; a nota dele no Senior (contas de honorário: Serviços Terceiros PJ 84 e PF 83, e as "R - ..." delas) **sai de Custos**, nos meses do primeiro ao último lançamento do DP para aquela pessoa, e só para quem tem o fornecedor ligado (aba PJs > "Pessoas e fornecedor no Senior"). Quem não tem o módulo `custo_pessoal` não recebe esse ajuste: vê Custos como na tela Custo por Centro de Custo. Regra e testes em `src/lib/pjs/mesclar.ts` e `tests/pjs-mesclar.test.ts`. A tela Custo por Centro de Custo continua mostrando as notas (podem aparecer ali); ela não soma pessoal.
- Filtro **Receita: Líquida | Bruta**: líquida desconta as retenções (padrão, como o Rito); bruta não desconta nada. No Rito de Gestão a bruta é diferente: as retenções saem do faturamento e entram em Impostos, e o resultado fica igual ao da líquida (o link do Rito para esta tela abre em líquida).
- Visão **Empresa** desconta dos contratos a **estrutura administrativa** (centros `ADMINISTRATIVO`: custos e pessoal). **Só contratos**, **Engenharia** e **Ambiental** não incluem a estrutura.
- **210 + 230** (confirmado pelo João em 27/10/2026): o custo do 3687 está no 210 e a receita do 3687 no 230; juntos (`CENTROS_JUNTOS`, padrão) mostram o resultado real. Dá para separar.
- Período padrão: janeiro ao **último mês fechado** (e, com pessoal, até onde a folha está carregada). O mês em andamento aparece hachurado e fica fora das comparações; meses sem folha avisam que o resultado está sem pessoal.

## Diferença conhecida para o Rito de Gestão

O Rito (`rito_financeiro.resultado_por_ccu`) calcula **margem real = (faturamento líquido + notas de débito) − (custo financeiro + impostos + custo de pessoal)**, e o faturamento líquido do Rito desconta uma alíquota sobre **todo** o faturamento (no CT 3748 o líquido é 77,85% do bruto em jan–abr/2026), não só as retenções das notas (6,15% na AGA MSG, p.ex.). Por isso o resultado desta tela é **maior** que a margem real do Rito. O custo financeiro e o de pessoal batem com o Rito (CCU 190: pessoal 63.945,17 em jan, 69.195,52 em fev, 97.300,06 em mar, 85.859,03 em abr; custo financeiro de abril 25.152,98). **Decisão pendente com o financeiro:** qual alíquota de imposto sobre o faturamento entra aqui. Enquanto isso, a tela diz isso em "Como o resultado é calculado" e a opção **Bruta** mostra o resultado sem desconto algum.

## Acesso

- Página: módulo `medicao` (layout). API: `medicao` + `custos`, com o mesmo escopo por centro de custo e o mesmo filtro de área do topo das outras telas.
- **Custo de pessoal** só vai para quem tem o módulo exclusivo `custo_pessoal` (`podePessoal`); sem ele o campo `pessoal` vai `null` e o resultado é "antes do pessoal", com aviso na tela.

- **Pessoal dividido pelo timesheet** (16/12/2026): o custo de quem tem o timesheet aprovado no mês (Vindula) já chega dividido entre os centros dos contratos, pelas horas; a soma continua igual e `rateioTimesheet` diz se há divisão. Ver `docs/timesheet.md`.
- **Rateio ADM** (ligado em 16/12/2026, com autorização do João): o custo de pessoal que fica nos núcleos ADM (CLT e PJ da sede que **não** fazem timesheet) **sai dos núcleos e entra nos contratos**, mês a mês, **60% pelo número de pessoas + 40% pelo faturamento bruto** (com o medido ainda sem nota). Os movimentos de cada mês somam **zero centavos**: o total da empresa e o "Resultado da empresa" **não mudam**; o que muda é onde o custo aparece (as visões "Só contratos", Engenharia, Ambiental e a aba Resultado de cada contrato agora carregam a parte do ADM; a "Estrutura administrativa" perde o pessoal dos núcleos). `centros[].rateioAdm` informa quanto do Pessoal veio do rateio e `rateioAdm` (topo) alimenta os avisos; se o rateio falhar, o custo fica nos núcleos e a tela avisa. A tela **Custo por centro** não muda. Regra, conferência e rollback em `docs/rateio-adm.md`.

## Impostos da empresa nos contratos (17/12/2026, pedido do João)

Os impostos que a empresa paga por conta própria (guias de PIS, COFINS, IRPJ, CSLL, IPTU, taxas) estão lançados no Senior quase todos nos centros administrativos, e por isso o resultado dos contratos não mostrava imposto nenhum. A regra, em `src/lib/resultado/impostos.ts` (puro, com testes em `tests/resultado-composicao.test.ts`):

- **PIS e COFINS** (contas 168 e 165): divididos entre os **contratos pela receita bruta de cada mês** (quem faturou mais leva mais). Mês em que nenhum contrato faturou: ficam onde foram lançados.
- **Demais impostos** (IRPJ, CSLL, IPTU, ITR, parcelamento de impostos, taxas de alvará e de fiscalização, IR dos sócios): vão para o centro **ADM Financeiro** (CCU 102265). A lista sai do plano de contas (grupos "Impostos e taxas" e "Impostos s/ vendas", contas ativas, fora as retidas), não é digitada.
- Tudo em **centavos inteiros e mês a mês**: a soma dos centros depois é **exatamente** a de antes (o resultado da empresa não muda). O que se retém na nota (retenções) continua saindo da receita: não conta duas vezes.
- A conta usa **todos** os contratos (o peso de um depende dos outros) e só os centros que a pessoa vê saem na resposta (`centros[].impostosEmpresa`, nas duas bases do custo, pagamento e competência). Com o filtro de contratos do topo ou o escopo restrito, a parte de cada contrato **não muda**.
- Tela: filtro **Impostos da empresa: Nos contratos | Onde foram lançados** (padrão: nos contratos; URL `imp=0` volta ao Senior como está). Não se aplica a **Custos: Reembolsáveis**. Se a leitura falhar, os impostos ficam onde estão e a tela avisa (`impostosEmpresa.erro`).
- **Provisões** (férias, 13º e encargos) já estão no custo de pessoal, centro a centro: não mudam de lugar.
- A base de divisão (receita bruta do mês) é uma escolha de gestão, não regra fiscal.

## Filtros e composição (17/12/2026)

- **Contratos** (lista suspensa do topo, a mesma das outras telas) e **Cliente** agora existem na tela. O resultado, a ponte e a composição valem só para o que está escolhido; um aviso diz quantos contratos estão no filtro e leva a "Ver todos". O filtro vem do cookie `visao_ccus`, já aplicado pela API (`selecaoAtiva`).
- Filtros novos: **Impostos da empresa** (acima) e o botão **Com rateio ADM | Sem rateio ADM** (URL `rad=0` = sem rateio: o custo de pessoal dos núcleos fica onde as pessoas estão lançadas). O mesmo botão está no Custo de pessoal. A tabela "Todos os contratos" e a tabela mês a mês do contrato mostram as colunas **Timesheet** e **Rateio ADM** (dentro de Pessoal). Mês em aberto: a parcela do faturamento do rateio usa a proporção do último mês fechado (aviso na tela; `rateioAdm.referencias`).
- **De onde vem o resultado** (`src/lib/resultado/composicao.ts` + `ComposicaoDoResultado.tsx`): receita bruta → retenções → receita líquida → custos de fornecedores e da operação **por tipo de conta do Senior** → impostos da empresa → custo de pessoal (pessoas lançadas no centro, **timesheet**, **rateio ADM**) → resultado, com a primeira coluna no período escolhido (fecha com os indicadores do topo) e a comparação à escolha: **Período escolhido × anterior** (quando o anterior do mesmo tamanho cabe), **Últimos 3 meses × 3 antes** e **Último mês × mês anterior** (o mês em andamento fica de fora; no período padrão, que não tem "período anterior", abre nos últimos 3 meses), com variação em R$ e %, % da receita, aba **Mês a mês** e "O que mais subiu". O grupo "Pessoal" do plano do Senior aparece como "Pessoal · contas a pagar (fora da folha)" para não se confundir com o custo de pessoal da folha. Os números são os de `resumir`: a última linha fecha com o resultado da tela, ao centavo (testado). Aparece na tela da empresa/área, na gaveta de cada contrato e na aba Resultado do contrato, com links para Custos, Custo de pessoal, Rateio timesheet e Rateio ADM.
- `centros[].timesheet` informa quanto do Pessoal veio da divisão por timesheet (depois − antes; soma zero na empresa).
- No Excel entram as colunas **Impostos da empresa**, **Timesheet** e **Rateio ADM** (cada uma já está dentro de Custos ou de Pessoal).
- Na aba **Custo de pessoal do contrato** o quadro "Do custo de pessoal ao Resultado" mostra como as pessoas lançadas no centro viram o Pessoal do Resultado (± timesheet, ± rateio ADM).

## O que a tela traz

Filtros (período, contratos, cliente, visão, receita líquida/bruta, custos todos/próprios/reembolsáveis, custo por pagamento/competência, pessoal, impostos da empresa, rateio ADM, 210+230) · indicador principal com comparação com o período anterior · ponte da receita ao resultado · leituras automáticas (prejuízo, concentração, margens, custo sem receita, tendência dos últimos 3 meses, contratos que terminam em 90 dias, medido sem nota) · mês a mês (receita, custos, pessoal, resultado) · margem e resultado acumulado · por área · ranking · receita × margem · mapa de resultado contrato × mês · tabela de todos os contratos (ordenável, com situação relativa à carteira) · gaveta/aba do contrato com ficha, prazo, valor do contrato × receita e tabela mês a mês · Excel.

As leituras só afirmam o que os números mostram e comparam com a própria carteira e com meses anteriores (nenhum limite de "bom" ou "ruim" inventado).

## Código

- `src/lib/resultado/calculo.ts` (conta, totais, agrupamento, selos, insights, 210+230), `receitaPorCentro.ts` (receita por centro; a soma é idêntica ao `consolidarFaturamento`), `montar.ts` (junta o custo da tela de custos e aplica as escolhas de impostos e rateio ADM).
- `src/lib/resultado/impostos.ts` (regra dos impostos, pura), `impostosServidor.ts` (lê o que está lançado, só leitura), `composicao.ts` (composição e "o que mais subiu", pura).
- `src/app/api/resultado-operacional/route.ts`, `src/components/resultado/*`, `src/components/custoPessoal/PessoalNoResultado.tsx`.
- Testes: `tests/resultado-operacional.test.ts` (conta, bruta × líquida, pessoal null, margem sem receita, soma por centro = consolidado, montagem, 210+230, insights) e `tests/resultado-composicao.test.ts` (impostos: divisão, soma igual ao centavo, mês sem receita, crédito; montagem com impostos e rateio ADM; composição fechando com o resultado).

## Rollback

Reverter o PR. Nada é gravado: só lê dados locais já sincronizados com o Senior. Para desligar só o rateio ADM, reverter o PR que o ligou (o custo dos núcleos volta para a estrutura administrativa); ver `docs/rateio-adm.md`. Para ver os impostos como o Senior os tem, sem reverter nada, use o filtro **Impostos da empresa: Onde foram lançados** (`imp=0`).
