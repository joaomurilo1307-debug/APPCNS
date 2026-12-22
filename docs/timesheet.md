# Timesheet (Vindula) e o rateio do custo de pessoal

Pedido do João (16/12/2026): quem tem o timesheet **aprovado** no mês tem o **custo da pessoa dividido entre os contratos** em que lançou horas, na proporção das horas. O timesheet vive no Vindula; aqui só chega a carga mensal (horas, situação e o mapa de cada contrato para um centro de custo).

> Não confundir com o **Timesheet automático** (`TimesheetAuto*`, `src/lib/timesheetAuto/`): aquele deduz horas das tarefas do próprio sistema. Este lê o timesheet lançado no Vindula e divide o **custo de pessoal**.

## A regra (`src/lib/timesheet/rateio.ts`, puro)

1. **Só "Aprovado" divide.** Aberto, Pendente (aprovação pendente), Reprovado ou sem lançamento: o custo fica no **centro de origem** (o da folha; para PJ, o da tabela do DP).
2. O que se divide é o **custo todo do mês**: na folha CLT, o total do Rito com as provisões (e o pró-labore, quando houver); no PJ, o valor lançado pelo DP.
3. A divisão é pelas **horas** lançadas em cada contrato. Cada contrato do Vindula aponta para um centro de custo (mapa abaixo); contratos do mesmo centro se somam.
4. **Horas em contrato sem centro de custo** (férias, atestado, ausências, treinamentos, tempo ocioso, atividades administrativas, proposta, licitação...) **ficam no centro de origem** da pessoa, na mesma proporção de antes: a pessoa continua com essa fatia onde já estava.
5. **O total da pessoa no mês nunca muda, nem por um centavo**: a divisão é feita em **centavos inteiros** (maior resto: cada componente da folha e o valor do PJ é repartido sem perder nem criar centavo; o total da linha sai da soma dos componentes), então a soma dos centros é **idêntica** ao que era antes, em qualquer tela que some. É só uma divisão, feita **na leitura**: as linhas gravadas e os meses fechados do Custo de pessoal não são tocados.
6. A pessoa do timesheet e a da folha/PJ são ligadas **pelo nome** (sem acento, sem diferença de caixa). Se não houver igual, só liga por aproximação quando há **um único** candidato com o mesmo primeiro e o mesmo último nome (e todos os nomes de um lado estão no outro). Ambíguo, sem candidato ou **nome com mais de uma matrícula** (homônimo): **nada é movido**. Nunca se adivinha.
7. Qualquer falha ao ler o timesheet devolve o custo **sem divisão** (a tela segue como antes).

## Onde aparece

- **Custo de pessoal** (visão geral, detalhe do centro, aba do contrato): os valores já vêm divididos. Na folha do centro (e no quadro de PJ), a pessoa dividida leva a etiqueta **"timesheet NN%"** (a parcela do custo dela que ficou ali). "Pessoas" passa a contar **equivalentes** (quem divide o custo conta a parcela em cada centro; a soma dos centros continua igual ao número de pessoas).
- **Resultado Operacional**: `pessoal` de cada centro já vem dividido (a soma continua igual), e a legenda diz "dividido pelo timesheet aprovado". O PJ continua contando uma vez só (a nota do fornecedor ligado sai de Custos).
- Quem não tem o módulo `custo_pessoal` não vê nada disso (mesma regra da folha).

## Aba de conferência

Em Custo de pessoal, a aba **Rateio timesheet** mostra mês a mês quantas pessoas (CLT e PJ) foram divididas, quanto custo, o total **antes e depois** (a diferença tem que ser 0,00), o que cada centro enviou e recebeu e, sob demanda, pessoa a pessoa (auditado: `custo_pessoal.ver_rateio_timesheet`). Lista também o que ficou sem dividir. Código: `src/lib/timesheet/conferencia.ts` (puro) e `src/app/api/custo-pessoal/rateio-timesheet/`. O custo dos núcleos ADM de quem **não** faz timesheet tem outra regra: `docs/rateio-adm.md`.

## Da hora ao percentual e ao valor (conferência e Rito)

Na aba **Rateio timesheet** e no demonstrativo do Rito, cada pessoa dividida mostra a conta inteira, do minuto ao centavo: **horas aprovadas no mês** (a soma das horas lançadas), **horas de cada destino**, **percentual** (horas do destino ÷ horas aprovadas, com 2 casas; a conta usa as horas exatas) e **valor**. A coluna "Fecha?" só diz "sim" quando as horas dos destinos somam as horas aprovadas **e** os valores somam o custo da pessoa, ao centavo.

- O **valor** de cada destino vem da divisão em centavos inteiros do rateio (nunca é refeito pelo percentual); o centavo que sobra vai para o destino de maior resto. O percentual mostrado é a leitura das horas, por isso "custo × percentual" numa calculadora pode diferir em 1 centavo.
- **Horas sem centro de custo** (contrato do Vindula sem mapa, férias, atestado) ficam no centro onde o custo já estava, e a linha desse centro mostra "inclui Xh sem centro de custo". Se o centro de origem também recebe horas lançadas, as duas somam na mesma linha. Quando o custo estava em mais de um centro, os minutos sem centro se repartem entre eles na proporção do custo de cada um, em minutos inteiros (o resto vai para as maiores sobras, como nos centavos).
- Quem tem **CLT e PJ no mesmo mês** (o plano de horas é o mesmo) conta as horas **uma vez** nos totais do mês.
- **Por contrato:** horas de cada contrato, horas e parcela das horas de cada pessoa dentro dele e as duas frases de conferência (valores = custo das pessoas; horas dos contratos = horas aprovadas das pessoas).
- **O que cada centro enviou e recebeu:** acrescenta quantas pessoas enviaram e receberam e as horas lançadas por quem recebeu. A rota de resumo continua **sem nomes**; só a lista pessoa a pessoa (auditada) traz nome, horas e percentuais.
- Sem plano de horas para a pessoa (não deveria acontecer: só se divide quem tem plano), a tela mostra o percentual do valor e "–" nas horas. Resposta de rota sem os campos novos mostra a tela como era.

Código: `src/lib/timesheet/horas.ts` (puro: junta os planos do rateio aos valores), `porContrato.ts` (`conferirHorasDosContratos`), `servidor.ts` (`custoRateado` devolve também `planos`, campo opcional) e as rotas `rateio-timesheet` e `rateio-timesheet/pessoas`. Testes: `tests/timesheet-horas.test.ts` (dados inventados).

## Dados (só no banco: o repositório é público)

- `TimesheetHoras` (mês, pessoa, contrato, rateio, minutos) · `TimesheetStatus` (mês, pessoa, situação, quem avaliou) · `TimesheetContrato` (contrato do Vindula → `codccu`; vazio = sem centro). Nenhum nome, hora ou valor fica no código, nos testes ou na documentação.
- O mapa contrato → centro é ajustado pela carga (`mapa`) e **nunca é apagado pela carga de horas**. Contrato novo chega **sem centro** (as horas dele ficam na origem) até alguém mapear.

## Carga (chave `x-sync-key`)

`POST /api/senior/timesheet` com `{ meses: ["aaaa-mm"], horas: [{m, n, c, r?, min}], status: [{m, n, s, por?}], contratos?: [{n, st?, area?}], mapa?: [{n, ccu}], forcar? }`.

- **Substitui as horas e as situações dos meses listados** em `meses` (espelho do Vindula). Recusa (422) linha de um mês que não está em `meses`, hora absurda (mais de 31 dias no mês) e carga que traga **menos da metade** das linhas que o banco já tem no mês (a menos que venha `forcar: true`).
- `GET /api/senior/timesheet`: conferência sem mostrar horas de ninguém na tela: pessoas e horas por mês e situação, contratos com/sem centro e o diagnóstico do rateio (pessoas divididas, ligações por aproximação, quem ficou sem ligação, contratos sem centro com as horas aprovadas que ficaram na origem).
- Auditoria: `timesheet.carga` (meses e contagens; nunca nomes).

## Rotina mensal

1. Abrir o Vindula (`consominas.vindula.net`) no Chrome já logado e ler, para cada mês novo (ou ainda não aprovado), o **Relatório Geral** (Competência, Nome, Contrato, Rateio, Horas) e a lista de **Horas** (Nome, Situação, Avaliado por). Os meses anteriores também são relidos: as aprovações chegam depois.
2. Montar o JSON da carga e enviar com `POST /api/senior/timesheet` (`meses` = os meses relidos).
3. `GET /api/senior/timesheet`: conferir pessoas sem ligação e contratos novos sem centro; mapear os contratos novos (`mapa`) e reenviar.
4. Dezembro de 2026 em diante: o custo só existe depois que a folha do mês é carregada; até lá o mês aparece sem divisão.

## Código e testes

- `src/lib/timesheet/rateio.ts` (planos de rateio, ligação de nomes, aplicação às linhas; puro), `src/lib/timesheet/servidor.ts` (lê o banco e entrega a folha e o PJ já divididos), `src/app/api/senior/timesheet/route.ts` (carga e conferência).
- Consumidores: `src/app/api/custo-pessoal/route.ts`, `.../custo-pessoal/pessoas/route.ts`, `.../custo-pessoal/pj/route.ts`, `src/app/api/resultado-operacional/route.ts`; telas `CustoPessoalView`, `FolhaDoCentro`, `PjNoCustoPessoal`, `ResultadoOperacionalView`.
- Testes: `tests/timesheet-rateio.test.ts` (só Aprovado divide, hora sem centro fica na origem, ligação de nomes, o total da pessoa não muda em muitos casos, PJ; soma idêntica ao centavo por pessoa, por mês e nas duas telas que somam). Dados inventados.

## Rollback

Reverter o PR: as telas voltam a mostrar o custo no centro de origem. As tabelas `TimesheetHoras`, `TimesheetStatus` e `TimesheetContrato` podem ficar (nada as lê depois do rollback). Nada é gravado no Senior nem no Vindula.
