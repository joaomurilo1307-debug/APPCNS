# Rateio ADM: o custo de pessoal dos núcleos ADM dividido entre os contratos

Pedido do João (16/12/2026). Hoje o custo de pessoal dos **núcleos ADM** fica em cada centro de custo próprio. A regra pedida é **dividi-lo entre os contratos**, mês a mês, por um peso: **60% pelo número de pessoas** e **40% pelo faturamento bruto**.

> **Estado:** esta etapa entrega só as duas abas de **conferência** em Custo de pessoal (**Rateio timesheet** e **Rateio ADM**). O rateio ADM **ainda não entra** nos valores do Custo de pessoal por centro nem no Resultado Operacional: isso só muda depois que o João conferir e autorizar.

## A regra (`src/lib/rateioAdm/calculo.ts`, puro)

1. **O que se divide ("o custo dos núcleos ADM").** O custo de pessoal que ficou nos 15 núcleos ADM (`NUCLEOS_ADM`, `src/lib/custoPessoal/escopo.ts`) **depois do rateio do timesheet**: folha, provisões e pró-labore da folha CLT, mais o PJ do DP lançado nesses centros. Quem faz timesheet (Meio Ambiente, Sustentabilidade etc.) continua dividido **pelas horas aprovadas**: a parte do custo dessas pessoas que o timesheet já mandou para os contratos **não** entra aqui. O que **sobra** no núcleo delas (horas em contrato sem centro, como férias, ou timesheet ainda não aprovado no mês) **entra** no custo a ratear (decisão a confirmar com o João).
2. **Quem recebe ("os contratos").** Os centros de custo que **não são** um dos núcleos ADM e cuja ficha (`Contrato.tipo`) não é `ADMINISTRATIVO`. Centro administrativo fora dos núcleos **não recebe e não entra na base**: o custo dele continua nele e aparece em "Fora do rateio", para decisão.
3. **O peso de cada contrato**, mês a mês:
   `peso = 60% × (pessoas do contrato ÷ pessoas de todos os contratos) + 40% × (faturamento bruto do contrato ÷ faturamento bruto de todos os contratos)`.
   Exemplo: um contrato com 20% das pessoas e 10% do faturamento fica com 0,6 × 20% + 0,4 × 10% = **16%** do custo dos núcleos no mês.
   - **Pessoas** = equivalentes de tempo integral da folha CLT depois do timesheet (quem divide o custo entre dois contratos conta a parcela em cada um). PJ não entra na contagem de pessoas.
   - **Faturamento bruto** = a receita bruta da tela de Resultado Operacional (notas fiscais + notas de débito + o medido ainda sem nota; `receitaPorCentro`). Na aba dá para tirar o medido sem nota.
   - Os totais (denominadores) são os dos **contratos que recebem**, então os pesos somam 100% e o custo todo é distribuído.
4. **Sem uma das parcelas.** Se nenhum contrato tem faturamento no mês, a divisão usa só as pessoas (e vice-versa), e a tela avisa. Sem pessoas e sem faturamento em todos os contratos, **nada é dividido** (o custo fica nos núcleos) e a tela avisa.
5. **Soma idêntica ao centavo.** A divisão é feita em **centavos inteiros** (maior resto, `repartirCentavos`, o mesmo do timesheet), grupo a grupo (folha, provisões, pró-labore, PJ): a soma dos contratos é exatamente o custo dos núcleos, e a aba mostra a diferença (tem que ser 0,00). No empate de um centavo vale a ordem numérica do centro de custo.
6. Mês sem folha não entra. Mês aberto aparece marcado como "em aberto".

## As duas abas (Custo de pessoal)

- **Rateio timesheet** (`/api/custo-pessoal/rateio-timesheet` e `.../pessoas?mes=aaaa-mm`): por mês, quantas pessoas (CLT e PJ) foram divididas e quanto custo; o total antes e depois da divisão (diferença 0,00); o que cada centro enviou e recebeu; e, sob demanda, pessoa a pessoa (cada abertura vai para a auditoria `custo_pessoal.ver_rateio_timesheet`). Lista também o que ficou sem dividir (contratos do timesheet sem centro, pessoas sem ligação, homônimos). Código: `src/lib/timesheet/conferencia.ts` e `RateioTimesheetView`.
- **Rateio ADM** (`/api/custo-pessoal/rateio-adm?pp=60&semNota=1`): de onde vem o custo (por núcleo ADM e grupo), para onde vai (por contrato: pessoas, %, faturamento, %, peso e valor por grupo), a conta conferida para um contrato, a matriz mês × contrato e o que fica fora do rateio. `pp` = peso das pessoas em % (0 a 100; padrão 60), para simular; `semNota=0` tira o medido ainda sem nota do faturamento. Exporta para Excel. Código: `src/lib/rateioAdm/{calculo,servidor}.ts` e `RateioAdmView`.

**Acesso:** as duas exigem o módulo restrito `custo_pessoal`; a do ADM exige também `medicao` e **ver todos os centros de custo** (o peso de um contrato depende de todos os outros). Nenhuma devolve nome de pessoa, exceto a lista pessoa a pessoa do timesheet, que é auditada.

## Dados

Nada novo é gravado: as duas abas só leem (`CustoPessoalMes`, `PjCustoMes`, timesheet, medição, faturamento e fichas dos contratos). Nenhum nome, valor ou CNPJ de pessoa fica no código, nos testes ou aqui (repositório público).

## Decisões em aberto

- Ativar o rateio ADM no Custo de pessoal por centro e no Resultado Operacional (hoje só conferência).
- Faturamento com ou sem o medido ainda sem nota (hoje com, como na receita bruta; dá para simular na aba).
- Centros administrativos fora dos núcleos (hoje ficam como estão) e o que sobra no núcleo de quem faz timesheet (hoje entra no rateio).

## Testes

`tests/rateio-adm.test.ts` (exemplo dos 16%, soma idêntica ao centavo em 2.000 cenários, parcelas ausentes, pesos fora do intervalo, mês montado à mão) e `tests/timesheet-conferencia.test.ts` (antes × depois, enviou × recebeu, pessoa a pessoa, diferença detectada). Dados inventados.

## Rollback

Reverter o PR: as duas abas somem e o Custo de pessoal volta a ter só a visão por centro. Nada é gravado, então não há dado a desfazer.
