# Rateio ADM: o custo de pessoal dos núcleos ADM dividido entre os contratos

Pedido do João (16/12/2026). Hoje o custo de pessoal dos **núcleos ADM** fica em cada centro de custo próprio. A regra pedida é **dividi-lo entre os contratos**, mês a mês, por um peso: **60% pelo número de pessoas** e **40% pelo faturamento bruto**.

> **Estado:** as duas abas de **conferência** em Custo de pessoal (**Rateio timesheet** e **Rateio ADM**) estão no ar desde 16/12/2026 (PR #121). Depois da conferência, o João autorizou ("pode ligar") e o rateio ADM **já entra em Pessoal no Resultado Operacional** (ver "Onde entra no Resultado Operacional"). A aba **Custo por centro** e `/api/custo-pessoal` **não mudam**: continuam mostrando o custo no centro onde a pessoa está.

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
7. **Mês em aberto (17/12/2026).** O faturamento de um mês ainda em lançamento fica incompleto e faria o contrato que já faturou receber uma parte grande demais. Nos meses **depois do último mês fechado** do custo de pessoal, a parcela do **faturamento** usa a proporção do **último mês fechado** (que tenha faturamento nos contratos); a parcela das **pessoas** continua sendo a do próprio mês. Fechado o mês, passa a valer o faturamento dele. Sem mês fechado antes (ou sem faturamento nele) o mês usa o próprio faturamento. A soma continua idêntica ao centavo. A conferência mostra de qual mês veio a proporção (`faturamentoDe`) e o Resultado avisa (`rateioAdm.referencias`).

## As duas abas (Custo de pessoal)

- **Rateio timesheet** (`/api/custo-pessoal/rateio-timesheet` e `.../pessoas?mes=aaaa-mm`): por mês, quantas pessoas (CLT e PJ) foram divididas e quanto custo; o total antes e depois da divisão (diferença 0,00); o que cada centro enviou e recebeu; e, sob demanda, pessoa a pessoa (cada abertura vai para a auditoria `custo_pessoal.ver_rateio_timesheet`). Lista também o que ficou sem dividir (contratos do timesheet sem centro, pessoas sem ligação, homônimos). Código: `src/lib/timesheet/conferencia.ts` e `RateioTimesheetView`.
- **Rateio ADM** (`/api/custo-pessoal/rateio-adm?pp=60&semNota=1`): de onde vem o custo (por núcleo ADM e grupo), para onde vai (por contrato: pessoas, %, faturamento, %, peso e valor por grupo), a conta conferida para um contrato, a matriz mês × contrato e o que fica fora do rateio. `pp` = peso das pessoas em % (0 a 100; padrão 60), para simular; `semNota=0` tira o medido ainda sem nota do faturamento. Exporta para Excel. Código: `src/lib/rateioAdm/{calculo,servidor}.ts` e `RateioAdmView`.

**Acesso:** as duas exigem o módulo restrito `custo_pessoal`; a do ADM exige também `medicao` e **ver todos os centros de custo** (o peso de um contrato depende de todos os outros). Nenhuma devolve nome de pessoa, exceto a lista pessoa a pessoa do timesheet, que é auditada.

## Onde entra no Resultado Operacional

`GET /api/resultado-operacional` (só para quem tem o módulo `custo_pessoal`) aplica o rateio sobre o Pessoal de cada centro (`src/app/api/resultado-operacional/route.ts`):

- Usa **sempre os pesos padrão** (60% pessoas + 40% faturamento bruto, com o medido ainda sem nota); mudar os pesos na aba **só simula** e a aba avisa isso.
- `movimentosDoRateioAdm` (`src/lib/rateioAdm/calculo.ts`) transforma cada mês do rateio em movimentos de R$: **negativo nos núcleos ADM** (o custo sai) e **positivo nos contratos** (o custo entra). A soma dos movimentos de cada mês é **exatamente zero centavos**: o total da empresa (e a linha "Resultado da empresa") **não muda**; só passa da estrutura administrativa para os contratos. Mês em que o que sai e o que entra não fecham ao centavo (por exemplo, nenhum contrato pode receber) **não move nada** e o custo fica nos núcleos.
- A conta usa **todos os contratos** (o peso de um contrato depende dos outros), mas o movimento só é aplicado aos centros que a pessoa **pode ver**. Quem vê todos (o caso do rateio) fecha a soma da empresa; quem tem acesso a poucos centros vê só o que cai neles.
- `centros[].rateioAdm` informa, por centro e mês, quanto do `pessoal` veio do rateio (positivo no contrato que recebeu, negativo no núcleo que perdeu). O `pessoal` **já inclui** esse valor; a informação só serve para a tela explicar ("inclui R$ X do rateio ADM", na aba Resultado do contrato). O topo da resposta traz `rateioAdm: { ativo, pesoPessoas, comSemNota, erro? }` para os avisos da tela.
- Se o cálculo do rateio falhar, o custo fica nos núcleos (como antes), `rateioAdm.erro` é `true` e a tela avisa. Nada mais depende dele.
- **O que aparece diferente:** no Resultado Operacional, o Pessoal dos núcleos ADM cai para o que não entrou no rateio e o Pessoal dos contratos sobe; as visões "Só contratos", Engenharia e Ambiental agora **carregam a parte do ADM**; "Estrutura administrativa" fica só com os custos do Senior desses centros e com o pessoal dos centros administrativos fora dos núcleos. A aba **Custo por centro** não muda.

## Botão "Com rateio ADM | Sem rateio ADM" (17/12/2026)

- O mesmo botão (`src/components/FiltroRateioAdm.tsx`, URL `rad=0` = sem rateio) está no **Resultado Operacional** (empresa e aba do contrato) e no **Custo de pessoal** (tela da empresa e aba do contrato). Padrão: com rateio. A soma da empresa é a mesma nos dois casos.
- **Resultado Operacional:** a tabela "Todos os contratos" e a tabela mês a mês do contrato ganham as colunas **Timesheet** e **Rateio ADM** (já estão dentro de Pessoal; a do rateio some com "Sem rateio ADM").
- **Custo de pessoal:** o quadro "Do custo de pessoal ao Resultado" (aba do contrato) obedece ao botão e a tela da empresa ganha o quadro "Do custo de pessoal ao Resultado, por centro" (pessoas lançadas + timesheet = custo do centro + rateio ADM = Pessoal no Resultado; `src/lib/custoPessoal/noResultado.ts`). Os números vêm de `/api/resultado-operacional`; as tabelas de folha (**Custo por centro**) não mudam.
- Custos, Ao vivo, Visão geral e P0 não têm botão: não carregam custo de pessoal (ficam de fora dessas telas).

## Dados

Nada novo é gravado: as duas abas só leem (`CustoPessoalMes`, `PjCustoMes`, timesheet, medição, faturamento e fichas dos contratos). Nenhum nome, valor ou CNPJ de pessoa fica no código, nos testes ou aqui (repositório público).

## Decisões em aberto

- Mostrar o rateio ADM dentro das tabelas de folha do Custo de pessoal por centro (hoje elas continuam com o custo onde a pessoa está; o rateio aparece no quadro "Do custo de pessoal ao Resultado").
- Faturamento com ou sem o medido ainda sem nota (hoje com, como na receita bruta; dá para simular na aba, mas o Resultado usa sempre com).
- Centros administrativos fora dos núcleos (hoje ficam como estão) e o que sobra no núcleo de quem faz timesheet (hoje entra no rateio).

## Testes

`tests/rateio-adm.test.ts` (exemplo dos 16%, soma idêntica ao centavo em 2.000 cenários, parcelas ausentes, pesos fora do intervalo, mês montado à mão, os **movimentos do Resultado**: sai dos núcleos, entra nos contratos, soma zero em cada mês em 400 cenários, mês que não fecha não move nada, e o **mês em aberto**: usa o faturamento do último mês fechado, soma zero em 300 cenários), `tests/pessoal-no-resultado.test.ts` (pessoas lançadas + timesheet + rateio ADM = Pessoal no Resultado, com e sem o botão; a soma da empresa não muda), `tests/resultado-operacional.test.ts` (a série do rateio acompanha o centro, soma zero na empresa e segue no 210 + 230) e `tests/timesheet-conferencia.test.ts` (antes × depois, enviou × recebeu, pessoa a pessoa, diferença detectada). Dados inventados.

## Rollback

- **Desligar só a ligação com o Resultado Operacional:** reverter o PR que a ligou (16/12/2026). O Resultado volta a mostrar o custo dos núcleos ADM na estrutura administrativa; as duas abas de conferência continuam.
- **Remover também as abas:** reverter o PR #121.

Nada é gravado, então não há dado a desfazer. Depois de reverter, esperar os dois builds do merge e rodar o `update` do projeto na Hostinger (POST sem corpo).
