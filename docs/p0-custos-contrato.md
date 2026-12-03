# P0 de custos do contrato (aba P0 > Custos de contrato)

O **P0** é a linha de base de custos de cada contrato: o **previsto, mês a mês**, que a área monta numa planilha (`P0 PREVISTO … DADOS PREVISTO`).
O sistema mostra esse previsto ao lado do **realizado do Senior** (aba Custos) e compara os dois. Nada é estimado: cada número é uma linha da
planilha da área, com a conta no nome do plano do Senior.

## O que entra e o que não entra

A planilha traz tudo. O sistema separa, na carga, em dois tipos (`P0Linha.tipo`):

| Tipo | O que é | Onde aparece |
|---|---|---|
| `CUSTO_CONTRATO` | o que entra no custo de contrato — **a mesma regra da aba Custos** (`src/lib/custos/planoContas.ts`): PJ, assistência médica, seguro, EPI/EPC, VA/VR, uniformes, contas “R - …” etc. | aba P0 > Custos de contrato e comparativo da aba Custos |
| `CUSTO_PESSOAL` | salário CLT, INSS, FGTS, férias, 13º e **provisões** (as contas que a regra tira do custo, mais a provisão por decisão do João, 27/10/2026) | aba P0 > Custos pessoais (só o **previsto**, por conta e mês; o realizado de pessoal entra quando a aba Custo de pessoal estiver validada com o Senior). **Nunca é somado ao custo de contrato** |

Observação: a conta 77 “Provisões” **não** está na lista de contas excluídas do sistema (`CONTAS_EXCLUIDAS_BASE`). No P0 ela foi para `CUSTO_PESSOAL`
por decisão do João. Se o Senior lançar algo na conta 77 de um contrato, o realizado conta como custo e o P0 não conta — a diferença aparece no comparativo.

## Dados

- `P0Versao` (um por CCU e versão: original = 1, aditivos = 2, 3…) e `P0Linha` (conta, mês, valor, histórico). Só adiciona tabelas.
- Os P0 ficam em `prisma/data/p0/<ccu>_v<versao>.json` e entram no banco por `prisma/seed-p0.ts`, que roda no boot (`docker-entrypoint.sh`).
  **Só cria a versão que ainda não existe**; nunca sobrescreve nem apaga um P0 carregado. Aditivo = arquivo novo com `versao` maior (o sistema lê a ativa mais nova).
- Gerar o JSON de uma planilha: o script que separa custo × pessoal e padroniza a escrita (conta, grupo e código do plano do Senior) está na pasta de trabalho
  do Núcleo (`scratchpad/p0_separar_custo.py`, `p0_padrao_sistema.py`, `p0_exportar_json.py`).

## P0 carregados

| CCU | Contrato | Fonte | Custo de contrato (R$) | Custos pessoais (R$) |
|---|---|---|---:|---:|
| 210 | MRN CT 3686/2023 + MRN CT 3687/2023 (3686 e 3687 analisados juntos no mesmo centro de custo; **v2**) | P0 3686 + P0 3687 | 10.045.548,84 | 9.394.443,61 |
| 230 | MRN CT 3687 LT (**v2**: só o LT) | P0 3687 LT | 8.049.034,43 | 1.259.968,54 |
| 102335 | MRN CT 4337/2026 (**v2**: Geotécnicos na conta 84) | controle de custos de 16/10/2026, aba “DADOS PREVISTO - P0” | 11.771.791,33 | 18.182.642,58 |
| 102345 | MRN CT 4343/2026 | P0 4343 PMRE | 12.844.088,67 | 1.555.784,43 |
| 102385 | MRN CT 4362/2026 | P0 4362 PLT02 | 5.616.316,25 | 783.306,16 |
| 102395 | MRN CT 4353/2026 - BIOTA | P0 4353 BAQ | 4.180.890,24 | 1.128.155,56 |

A v1 do 210 (só o 3686) e a do 230 (3687 + LT juntos, de 27/10) continuam no banco como histórico; o sistema lê a versão ativa mais nova (v2). A divisão da v2 segue a tabela da Denise, confirmada pela diretoria em 28/10/2026 (3686 + 3687 → 210; 3687 LT → 230). **Rollback da v2:** `UPDATE "P0Versao" SET ativa = false WHERE codccu IN ('210','230') AND versao = 2;` (volta a v1). Atenção ao comparar: no Senior a medição (receita) do contrato 3687 vai toda para o CCU 230.

**Nome que aparece no sistema:** o CCU 210 aparece como “MRN CT 3686 + 3687” e o CCU 230 como “MRN CT 3687 LT” (no Senior eles se chamam “MRN CT 3686/2023” e “MRN CT 3687/2023”; o Senior não é alterado). A troca está em `src/lib/contratos/nomesDeExibicao.ts` (usada por Medição, Previsão, Ao vivo e contestações via `nomesDosCentros`, e pela lista de centros por área) e, no banco, em `prisma/seed-nomes-contratos.ts` (roda no boot; só troca o que ainda está com o nome antigo do Senior, então um nome editado na ficha fica). Aprovação de OC e Programação de Pagamento continuam mostrando o nome do Senior, porque mostram o que está lá.

O 4337 é diferente dos demais: o previsto vem em **parcelas lineares** (1/36 por mês, 36 meses) e 32 contas sem previsão foram completadas com a **média realizada do CT 3581** (R$ 409.221,97, 1,4% do total; o histórico de cada linha diz “COMPLEMENTO MARCO 0”). A conta “Serviços Geotécnicos / Laboratório” (complemento) não existe no plano do Senior: entra com `codConta` nulo e grupo `semplano` (“Sem correspondência no plano do Senior”), casa pelo nome e nunca terá realizado por código. “Depreciação - Veículos” é negativa (−R$ 1.465.661,88) e, pela regra do sistema, fica no custo de contrato. Os valores têm frações de centavo e são guardados com a precisão da planilha; a tela arredonda por conta e mês, então o total na tela fica R$ 0,59 acima do da planilha.

**4337, v2 (02/12/2026, pedido da Denise).** A conta “Serviços Geotécnicos / Laboratório” (36 parcelas de R$ 5.685,63 = R$ 204.682,68) passou para a conta **84 – Serviços Terceiros PJ**, a que o Senior usa para esse serviço. O arquivo `prisma/data/p0/102335_v2.json` é a v1 com essas 36 linhas trocadas (conta, código 84 e grupo Pessoal; o histórico de cada linha registra a troca) e mais nada mudou: o total do custo de contrato continua R$ 11.771.791,33 e a conta 84 passa a somar as parcelas lineares de sempre mais essa (R$ 45.560,20 por mês). O grupo “Sem correspondência no plano do Senior” deixa de existir neste P0. A v1 continua no banco como histórico e o sistema lê a v2 (a ativa mais nova). **Rollback:** `UPDATE "P0Versao" SET ativa = false WHERE codccu = '102335' AND versao = 2;` (volta a v1). Teste: `tests/p0-102335-v2.test.ts`.

## Observações da Denise (02/12/2026)

1. **P0 na Receita e Medição.** O cartão “P0 × realizado, mês a mês” (`src/components/medicao/ReceitaContrato.tsx`) mostra, mês a mês, o P0 previsto, a receita bruta realizada e o desvio em R$ e em %. O mês em andamento aparece, mas só entra no desvio quando fechar; a linha de rodapé soma só os meses fechados. Esse cartão compara pelo **total do mês** (receita bruta: NF + ND + medido ainda sem nota). A comparação **linha a linha** (Coordenador com Coordenador, Biólogo com Biólogo…) vem logo abaixo e está descrita em “Receita linha a linha”.
2. **% de desvio.** Na aba P0 > Receita, abaixo de “Total previsto” e “Realizado (Senior)”, entram “Desvio (R$)” e “Desvio (%)” (`compararReceitaMensal`, em `src/lib/p0/horizonte.ts`). Verde = faturou mais do que o P0 previa, vermelho = faturou menos (o sinal é o contrário do custo). Mês em andamento mostra “em curso”; a coluna Total soma só os meses fechados.
3. **Custo em 3 meses.** O comparativo com o P0 (aba Custos e aba P0) ganhou a chave “1 mês / 3 meses”. Em 3 meses mostra, conta a conta, o total da janela (P0, realizado, diferença e %) logo depois do nome da conta, para a diferença aparecer sem rolar a tabela, e, à direita, o P0 e o realizado de cada um dos 3 meses que terminam no mês escolhido, com exportação para Excel (`compararHorizonte` e `src/components/p0/HorizonteP0.tsx`). Cada mês usa o mesmo critério do comparativo mensal, inclusive a regra dos reembolsáveis; mês fora do P0 aparece sem previsão e mês em andamento é avisado.
4. **CCU 102335, Geotécnicos na conta 84:** ver “4337, v2” acima.
5. **Tabelas mês a mês.** Padrão único `TabelaFixa` (`src/components/custos/tabelaFixa.tsx`, com as classes `.tm-*` em `src/app/globals.css`): colunas de largura fixa (`<colgroup>`), números sem quebra de linha, linhas de mesma altura (nome longo de conta ou de item usa até 2 linhas dentro da mesma altura, o resto vai no balão ao passar o mouse), primeira coluna parada na rolagem e elástica na largura, mapa de calor com texto sempre escuro. Aplicado ao plano de contas × mês, à receita item a item, aos custos pessoais e aos novos quadros. Conferido renderizando as telas no Edge com os dados reais do P0 dos contratos 102335 e 102345 (nenhum número cortado, linhas de 36 px em todas as tabelas; a rolagem para o lado fica dentro do quadro da tabela e a página não rola, conferido com janela de 1024 px). Antes cada tela usava `w-full` sem largura nas colunas e o navegador repartia o espaço pelo conteúdo.

## Receita linha a linha (03/12/2026)

Pedido do João: as linhas do P0 de receita (Coordenador, Biólogo…) e as linhas do contrato no Senior medem a mesma coisa e têm que bater uma com a outra, mês a mês. A primeira entrega comparava só o total do mês porque partia de uma premissa errada: a medição do Senior **tem** o realizado por linha do contrato (`linhas[].porMes`, por `seqCvs`); o que não existe é um vínculo explícito entre o item do P0 e essa linha, e por isso o pareamento é feito pelo nome.

- **Onde:** aba P0 > Receita (cartão “Previsto × realizado, linha a linha”, em `P0ReceitaContrato.tsx`) e aba Receita e Medição (bloco “P0 × realizado, linha a linha”, em `ReceitaContrato.tsx`). As duas telas usam `src/components/p0/ReceitaPorLinhaP0.tsx`.
- **Dados:** o previsto é o do P0 (`itensDoP0`: um item por conta, somando as parcelas do mesmo mês). O realizado é o medido nos pedidos, por competência, lido de `/api/medicao/[numCtr]?de&ate` para **cada contrato do centro de custo** (`useLinhasMedidas.ts`; só leitura, nada é gravado). Um contrato que não pode ser lido vira aviso e os outros seguem; só quando todos falham aparece o erro (os totais por mês continuam valendo).
- **Pareamento pelo nome** (`src/lib/p0/casarReceita.ts`). Etapas, da mais segura para a menos: **igual** (mesmo nome, sem diferença de acento, caixa, artigo, pontuação ou plural) → **parecido** (muda a separação das palavras, erro de digitação, plural trocado) → **contido** (o nome de um lado está inteiro no do outro e só há esse candidato; selo “parcial”) → **agrupado** (o P0 tem um item por função e o Senior, uma linha por frente de serviço: as linhas somam no item). Cada par mostra a certeza (selos “parecido”, “parcial”, “N linhas” e “k × m”) e abre o detalhe de quais itens e linhas foram juntados. Regras de segurança, todas cobertas por teste: número, equipe, júnior × pleno × sênior, fauna × flora e terrestres × voadores **nunca** casam; se a linha cabe em dois itens, **ninguém ganha** (não há palpite); o Senior corta a descrição em 70 caracteres, então a última palavra incompleta só vale como começo quando o nome parece cortado (64 caracteres ou mais). O que não casa fica nas seções “Só no P0” e “Só no Senior”, inteiro: nada é descartado e os totais fecham.
- **Meses e desvio:** o previsto só existe dentro do período do P0 e o realizado só até o mês atual. O desvio (realizado − previsto, em R$ e %) conta **só mês fechado** (anterior ao mês atual, dentro do período do P0 e já lido do Senior: `mesFechado`) e só nos pares. O mês em andamento aparece, mas fica fora do desvio. A cor da receita é a inversa do custo (verde = faturou mais do que o P0 previa); diferença menor que R$ 0,005 vale zero; sem previsto não há percentual.
- **Limite de 48 meses:** `/api/medicao` devolve no máximo 48 meses. Os meses anteriores ao primeiro devolvido aparecem com “–”, ficam fora do desvio e a tela avisa.
- **Conferência com a receita bruta:** a soma das linhas é o **medido nos pedidos**; a receita bruta do cartão mensal é **NF + ND + medido ainda sem nota**. São critérios diferentes e podem diferir de um mês para o outro. Quando a tela tem a receita bruta, o fim da tabela mostra as duas linhas e a diferença “receita bruta − linhas”, sem atribuir causa.
- **Mais de um contrato no CCU** (ex.: 210 e 230): entram as linhas de todos os contratos (id = “contrato/linha”) e a tela avisa; linhas com o mesmo nome em contratos diferentes somam juntas.
- **Resultado com os nomes reais (03/12/2026):** 230 → 36 das 38 linhas do Senior têm par (34 pares: 31 iguais, 1 parecido, 2 parciais; ficam de fora o reajuste, que o Senior chama de TAC, e a equipe 2 de flora, que o P0 não tem); 102385 → 22 de 22; 102345 → 21 de 23 (as duas que sobram têm erro de digitação no próprio nome do Senior). Os itens do P0 sem linha no Senior (o contrato do Senior tem menos linhas que o P0) aparecem em “Só no P0”.

## Telas

- **Contrato > P0 > Custos de contrato** (`src/components/p0/P0CustosContrato.tsx`): abre com o **hero** (`HeroP0.tsx`: faixa dos meses do P0 — fechados, mês em andamento e por vir — e três medidores: prazo, previsto que já venceu e realizado × previsto) e **atalhos fixos** de seção (`NavSecoesP0.tsx`). Depois: gráfico de acompanhamento do previsto (média, média móvel, realizado por cima),
  variação contra o mês anterior, desvio do realizado contra o P0, “o que variou” no P0, comparativo conta a conta, evolução por tipo de custo, representatividade e a tabela
  plano de contas × mês (clique na célula = linhas do P0 por trás do valor).
- **Contrato > Custos** (`VisaoContrato.tsx`): quando o contrato tem P0, entram a linha “P0 previsto” no gráfico, o KPI “Contra o P0”, as barras de desvio e o card
  **Comparativo com o P0** (logo abaixo de “O que variou”). Sem P0 cadastrado a tela fica como era.
- **/p0**: lista dos contratos e se o P0 já está cadastrado.

**Filtros e mês em andamento (27/10/2026).** Na aba P0 > Custos de contrato, além do período, dá para filtrar por tipo de custo (todos, custo próprio, reembolsável), por grupo de contas e por conta (busca). Os filtros valem para os cards, a faixa, os gráficos, o comparativo e a tabela ao mesmo tempo (`FiltrosP0.tsx`). O mês em andamento é acompanhado ao vivo: o realizado dele é só o que o Senior já pagou, comparado com o previsto do mês. Quando o P0 começa no mês atual (como o do 210 e do 230, que começam em out/26), nenhum mês fechou ainda e o medidor "Realizado × previsto" mostra o mês em andamento em azul, sem chamar de desvio; o "Maior diferença" do mês em andamento diz "do previsto ainda não pago", porque a conta ainda pode ser paga no mês.

**Custos pessoais e ponte com o P0 inteiro (27/10/2026).** A aba P0 > Custos pessoais (`P0PessoaisContrato.tsx`) mostra o previsto de pessoal do P0 (KPIs, gráfico mês a mês e tabela conta × mês, com período). A API é a mesma do custo de contrato, com `?tipo=pessoal` (`/api/p0/custos`), e vale a mesma permissão (quem vê os custos do centro de custo). A aba de custos de contrato mostra a ponte: **P0 inteiro = custo de contrato + custos pessoais**, para bater com a soma da planilha. Exemplo, 4337 (CCU 102335) em jun/2026: planilha R$ 832.067,61 (68 linhas) = custo de contrato R$ 326.994,20 (66 linhas) + pessoais R$ 505.073,41 (Salários R$ 305.891,40 + Provisões R$ 199.182,01).

## Reembolsáveis (regra do comparativo — `src/lib/p0/comparar.ts`)

Até set/2026 o Senior lançava todo o reembolsável numa conta só (“Despesas Reembolsáveis”, conta antiga); agora há várias contas “R - …”, e o P0 já vem com elas. Em cada mês:

- realizado ainda na conta antiga (nenhuma conta R lançada no mês) → as contas R do P0 são **somadas** e comparadas com a conta única;
- realizado já nas contas R → compara **linha a linha**; o que ainda cair na conta antiga aparece à parte, “sem previsão”.

O critério vem do dado de cada mês, não de uma data digitada. Situações: acima do P0, abaixo, igual, sem previsão (realizado sem linha no P0) e não realizado (previsto sem realizado).
O mês em andamento compara só o já pago e fica fora das barras de desvio. Meses fora do período do P0 não têm comparação; um mês dentro do período sem linhas (pausa) tem previsto zero.

## Aviso nos CCU 210 e 230 (custo e receita do 3687)

No Senior não existe centro de custo próprio para o 3687. Os **custos** do 3687 ficam no CCU 210, junto com os do 3686 (por isso o P0 do 210 é 3686 + 3687). O **faturamento** (medição) do 3687 vai para o CCU 230, junto com o 3687 LT (a receita do 230 é o 3687 LT mais o 3687). Quem analisa o 3687 precisa olhar o 210 (custo) e o 230 (receita) juntos.

Um aviso explica isso nas telas de centro de custo: página do CCU (`/contratos/[ccu]`), Custo por centro de custo, Receita e Medição (lista e detalhe), Previsão (com o CCU escolhido) e P0. Nas telas que listam vários centros aparece uma versão de uma linha. Texto e regra: `src/lib/contratos/avisosPorCentro.ts`; componente: `src/components/contratos/AvisoCentroDeCusto.tsx`; teste: `tests/avisos-centro.test.ts`. Para tirar o aviso, esvazie `AVISOS_POR_CCU`.

## Acesso

`GET /api/p0/custos`, `/api/p0/linhas` e `/api/p0/situacao` seguem a regra dos custos (`escopoDeCustos`/`podeVerCcu`): quem não vê os custos do contrato não vê o P0 (403).

## Testes

`tests/p0-comparacao.test.ts` (entra no `npm run test:financeiro`): soma de linhas, período, os dois modos de reembolsável, situações, casamento por código, mês fora do P0 e pausa, filtros e séries.

`tests/p0-horizonte.test.ts` (também no `test:financeiro`): janela de meses, comparativo de 3 meses (soma por conta, totais iguais aos de `compararMes`, mês fora do P0, reembolsável mudando de critério entre os meses, filtros) e a receita realizada × P0 com o desvio só nos meses fechados.

`tests/p0-102335-v2.test.ts` (também no `test:financeiro`): a v2 do 102335 tem as mesmas linhas e os mesmos totais da v1, só com Geotécnicos na conta 84 (36 × R$ 5.685,63) e o histórico da troca; e cada arquivo de P0 é uma versão diferente (o banco não aceita duas versões iguais do mesmo CCU).

`tests/p0-receita-linhas.test.ts` (também no `test:financeiro`): normalização dos nomes, cada etapa do pareamento (igual, parecido, contido, agrupado), os casos que **não** podem casar (número, equipe, cargo, fauna × flora), ambiguidade sem palpite, nome cortado em 70 caracteres, nada descartado nem repetido, independência da ordem, os contratos 230 e 102385 com os nomes reais, e a comparação mês a mês (previsto no período, realizado até o mês atual, desvio só em mês fechado e em pares, mês não lido, sem percentual com previsto zero, linhas que fecham com o total do P0 e com o total medido).
