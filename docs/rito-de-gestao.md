# Rito de Gestão

Tela `/rito-de-gestao` do app (módulo `rito_gestao`). Mostra para a diretoria, **nos gráficos que a Plataforma de Gestão já usava**, os números que os módulos **Contratos**, **Financeiro** e **Comercial** já têm. É só consulta: **nada é digitado aqui e nada vem de planilha**. Os dados chegam do Senior pelas mesmas rotinas desses módulos.

O Rito **não tem conta própria**. Faturamento, resultado operacional, custo ADM e lucro saem dos mesmos motores do Resultado Operacional (`src/lib/resultado/calculo.ts`), com os mesmos filtros e os mesmos padrões; a carteira sai da Receita e Medição e o comercial, do módulo Comercial. Com os mesmos critérios, o número do Rito é o do Resultado Operacional, e a própria tela confere isso (faixa "Confere com o Resultado Operacional", mais abaixo).

## Abas e de onde vem cada número

| Aba (`aba=`) | O que mostra | Fonte (a mesma dos módulos) |
|---|---|---|
| Resultado geral (padrão) | Cartões, quatro gráficos mês a mês, ponte da receita ao lucro e a DRE por tipo de custo | `/api/resultado-operacional` (receita e pessoal) e `/api/custos-conta` (custos), montados por `montarLinhas` como no Resultado Operacional |
| Por contrato (`contratos`) | Resultado de cada contrato mês a mês (mapa de calor), curva ABC (Pareto) e margem | Mesmas linhas, só contratos |
| Custo ADM (`adm`) | Custo dos núcleos administrativos: composição do mês, mês a mês e DRE | Mesmas linhas, só centros administrativos |
| Carteira (`carteira`) | Contratado, medido e saldo a medir por contrato; medição mês a mês | `/api/medicao` (Receita e Medição: pedidos de venda do Senior) |
| Comercial (`comercial`) | Painel do módulo Comercial (propostas, taxa de fechamento, contratos e vencimentos) e comparativo por ano | `/api/comercial`, com as regras do indicador do próprio módulo |

O Rito só lê `/api/resultado-operacional`, `/api/custos-conta`, `/api/contratos`, `/api/medicao` e `/api/comercial`. Não grava nada.

## Filtros

São os do Resultado Operacional, com os mesmos nomes e os mesmos padrões. O estado fica no endereço, então qualquer visão pode ser enviada por link.

| Filtro na tela | Parâmetro | Padrão | Outros valores |
|---|---|---|---|
| Período · mês de referência | `ano`, `mes` | último mês fechado (com pessoal, até onde a folha está carregada) | `ano` de 2026 a 2040; `mes` de 1 a 12 |
| Visão | `vis` | Empresa | `ENGENHARIA`, `AMBIENTAL` |
| Cliente | `cli` | todos | nome do cliente, como está no cadastro de contratos |
| Receita | `rec` | líquida (após retenções) | `bruta` |
| Custos | `tipo` | todos | `proprio`, `reembolsavel` |
| Custo por | `base` | data de pagamento | `competencia` |
| Pessoal | `pes` | com custo de pessoal | `0` (antes do pessoal) |
| Impostos da empresa | `imp` | nos contratos (PIS e COFINS pela receita) | `0` (onde foram lançados) |
| Rateio ADM | `rad` | ligado | `0` (sem rateio) |
| 210 + 230 | `junto` | juntos | `0` (separados) |

Além desses, `aba` escolhe a aba e `ccu` abre a gaveta de um contrato (ver abaixo).

- Valor desconhecido, em outra caixa ou sem permissão volta ao padrão e a tela nunca quebra (por exemplo `vis=engenharia`, `mes=13`, `aba=xyz`, `ccu` que não existe).
- A competência só fica habilitada quando o Senior já trouxe o custo por competência; sem isso vale a data de pagamento. Quem não tem acesso ao custo de pessoal nunca vê o pessoal nos números (a tela avisa) e o filtro "Pessoal" não aparece.
- Cada aba mostra só os filtros que fazem sentido: Resultado geral e Por contrato têm todos; Custo ADM tem período, contratos e critérios; a Carteira só período e contratos; o Comercial não tem barra de filtros.
- O selo "N filtros alterados" lista o que foge do padrão (só do que a pessoa vê) e "Restaurar padrão" limpa tudo. O filtro de contratos é o do Resultado Operacional: quando está ligado, a tela avisa que os números são só dos contratos escolhidos.
- Atalhos de período: "Último mês fechado", "Em andamento" (o mês de hoje, com custos e medição ainda sendo lançados) e "Ano todo".

### Custo por data de pagamento ou por competência

O botão "Custo por" escolhe em que mês cada custo entra. Pela **data de pagamento**, cada parcela cai no mês em que foi paga. Pela **competência**, a compra inteira cai no mês da nota fiscal (vale de 2026 em diante). A receita não muda; muda o mês de cada custo e, por isso, o resultado, o custo ADM e o lucro de cada mês. Os selos "Critérios aplicados" e a legenda dos gráficos dizem qual regime está valendo.

## Como cada número é calculado

- **Faturamento:** receita dos contratos no mês, líquida das retenções (padrão) ou bruta, a mesma da Receita e Medição.
- **Resultado operacional:** faturamento menos custos e pessoal dos contratos, **antes** do custo ADM. Os impostos da empresa entram nos contratos (PIS e COFINS pela receita), como no Resultado Operacional.
- **Custo ADM:** custos e pessoal dos centros administrativos (estrutura da empresa e ADM de área), mais os demais impostos pagos pela empresa (IRPJ, CSLL, IPTU e taxas), que ficam no ADM Financeiro. Com o rateio ADM ligado, o pessoal dos núcleos ADM vai para os contratos e aqui fica o que sobrou nos núcleos; sem o rateio, o custo ADM aparece inteiro.
- **Lucro:** resultado operacional menos custo ADM. É o resultado de **todos** os centros somados, já com os impostos pagos descontados, e fecha ao centavo com o total do Resultado Operacional. Imposto ainda não pago não entra. O lucro não muda com o rateio ADM.
- **Ponte e DRE por tipo de custo:** a ponte "da receita ao lucro" (`src/lib/rito/ponte.ts`) usa o mesmo `resumir` do Resultado Operacional em cada passo; a DRE abre o resultado nos tipos de conta do Senior, mês a mês, e a última linha é o mesmo número dos cartões.
- **Comparações (sem meta digitada):** a linha tracejada dos gráficos é a média mensal do ano até o mês de referência; os cartões comparam com o mês anterior e com o mesmo mês do ano anterior. O ano anterior só existe de 2027 em diante, porque a competência e o custo de pessoal do Senior só são confiáveis a partir de 2026.
- **Acumulado:** de janeiro até o mês de referência. O mês em andamento aparece hachurado e só entra no acumulado se for o mês de referência. Como os custos dele ainda não estão completos, a margem do mês em andamento aparece como "sem dado" nos gráficos.
- **Por área:** Engenharia e Ambiental mostram faturamento, resultado operacional e margem. Custo ADM e lucro são da empresa. Contrato sem área no cadastro entra na empresa, mas não nas áreas (a tela avisa).
- **Carteira:** contratado, medido e saldo são os da Receita e Medição. A cobertura em meses é o saldo a medir dividido pela média dos últimos 3 meses medidos; é uma conta simples, não um prazo contratual.
- **Comercial:** taxa de fechamento = valor ganho ÷ valor apresentado, contra a meta do módulo. Aditivos, cotações e propostas não enviadas ficam fora do valor apresentado, como no módulo.

## Conferência com o Resultado Operacional

A faixa "Confere com o Resultado Operacional" refaz, na própria tela, a conta do Resultado Operacional sobre as **mesmas linhas, com os mesmos critérios e o mesmo período**, e compara com o que o Rito mostra (`src/lib/rito/conferencia.ts`). O Rito soma mês a mês e o Resultado Operacional soma o período de uma vez; por isso a tolerância é de **R$ 0,015**: um centavo é arredondamento, dois centavos ou mais é diferença de verdade e a tela avisa em vez de mostrar número errado. O botão "Ver a conferência número a número" lista cada item e leva ao Resultado Operacional com os mesmos critérios e o mesmo período.

- **Empresa:** faturamento, resultado operacional, custo ADM e lucro.
- **Área e cliente:** só faturamento e resultado operacional (o custo ADM e o lucro são da empresa). O resultado é comparado com a linha "Total dos contratos" do Resultado Operacional. O título "Resultado · Engenharia" (ou "Ambiental") do próprio Resultado Operacional também desconta o ADM de área; o Rito não mostra o ADM nessas visões, então os dois números diferem exatamente pelo ADM de área, por desenho e não por erro.

## Gaveta do contrato

Clicar no nome do contrato (em Por contrato ou na Carteira) abre a ficha e a DRE do contrato, mês a mês, nos critérios da tela e no período de janeiro ao mês de referência. É a mesma gaveta do Resultado Operacional. O endereço guarda o contrato (`?ccu=`), então a gaveta abre direto pelo link.

- Com 210 e 230 juntos, tanto o 210 quanto o 230 abrem a linha "210 + 230"; separados, cada um abre o seu.
- Centro administrativo, código que não existe ou aba Comercial: nenhuma gaveta.
- Fecha no ✕, clicando fora ou com Esc. Se houver outro diálogo aberto por cima (origem do número, lançamentos da conta), o Esc fecha só esse.

## Excel

O botão "Exportar Excel" do topo gera as abas Resultado geral, Por contrato e Custo ADM, com os mesmos critérios da tela (escritos na observação da planilha); a Carteira tem o próprio botão. Na visão da empresa vão faturamento, resultado operacional, margem, custo ADM e lucro, mês a mês, com média e acumulado; nas visões por área e por cliente, faturamento, resultado operacional e margem. O mês em andamento leva asterisco no título (`dez/26*`), com a explicação na observação, porque os custos dele ainda não estão completos.

## P0

O P0 **não aparece no Rito** (nem como bloco, nem como comparativo): ele é um complemento da análise de custo e de receita de poucos contratos e fica nas telas Custos e Receita e Medição. O Rito não lê `/api/p0`.

## Acesso

- Módulo `rito_gestao`, **restrito**: administradores entram; os demais só com liberação individual no painel de acessos. É só consulta, sem nível de edição.
- Cada aba usa as mesmas rotas dos módulos de origem e respeita os acessos deles. Quem não tem acesso a um módulo vê o aviso de falta de acesso naquela aba (por exemplo, o Comercial). Ao liberar o Rito para quem não é administrador, liberar também os módulos de origem e, se for o caso, o Custo de pessoal: sem ele, o resultado, o custo ADM e o lucro aparecem sem a folha e a tela avisa.

## O que não foi replicado

Dois quadros da Plataforma não têm dado correspondente no app e ficaram de fora: o faturamento por origem (L × P) e o custo de participação em propostas. A Previsão do app é de **pagamentos** (custo), não de receita; por isso não foi usada como comparação.

## Reverter

O módulo não grava nada (sem tabela nova, sem configuração no banco). Para desfazer, reverter o merge do PR; não há dado para limpar.

## Testes

`tests/rito-gestao.test.ts` (incluído em `npm run test:financeiro`). Todos os dados de teste são inventados e os valores esperados foram calculados à mão, não copiados da saída do código:

- **Cálculos:** realizado por área e empresa (a soma das áreas fecha com a empresa ao centavo), lucro igual ao do Resultado Operacional, resumo de um número (mês, acumulado, média, mês anterior), margem, por contrato, curva ABC, custo ADM por núcleo, carteira, medição por mês, cobertura e comparativo comercial por ano.
- **Filtros:** leitura dos parâmetros (padrões, valores inválidos, sem permissão), selo de filtros alterados e o endereço do Resultado Operacional, com a ida e volta das 576 combinações de critérios.
- **Texto do período e título do mês na planilha:** "janeiro" sem repetição e asterisco só no mês em andamento.
- **Conferência:** um centavo bate, dois centavos não; o número errado é apontado só onde diverge; área e cliente só com contratos.
- **Ponte da receita ao lucro:** receita líquida e bruta, sem pessoal, com imposto e sem receita.
- **Gaveta:** abrir pelo CCU (210 e 230, centro administrativo, código desconhecido) e o período até o mês de referência.
- **Gráficos:** trechos com buracos, curva suave sem picos inventados, escala com o zero, mês mais próximo do cursor, cantos arredondados e número curto do eixo.
- **Acesso ao módulo** `rito_gestao`.

A conta com os **números reais** não está nos testes (o repositório é público): ela é feita pela própria faixa de conferência na tela, contra o Resultado Operacional, no mesmo período e com os mesmos critérios.
