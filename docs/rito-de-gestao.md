# Rito de Gestão

Tela `/rito-de-gestao` do app (módulo `rito_gestao`). Mostra para a diretoria, **nos gráficos que a Plataforma de Gestão já usava**, os números que os módulos **Contratos**, **Financeiro** e **Comercial** já têm. É só consulta: **nada é digitado aqui e nada vem de planilha**. Os dados chegam do Senior pelas mesmas rotinas desses módulos.

O Rito **não tem conta própria**. Faturamento, resultado operacional, custo ADM e lucro saem dos mesmos motores do Resultado Operacional (`src/lib/resultado/calculo.ts`), com os mesmos filtros e os mesmos padrões; a carteira sai da Receita e Medição e o comercial, do módulo Comercial. Com os mesmos critérios, o número do Rito é o do Resultado Operacional, e a própria tela confere isso (faixa "Confere com o Resultado Operacional e fecha com os totais", mais abaixo).

**Todo número abre a conta que o sustenta.** Cartões, passos da ponte, células do mês a mês e respostas da leitura executiva abrem a gaveta "De onde vem este número", e cada composição fecha ao centavo com o número da tela.

## Abas e de onde vem cada número

| Aba (`aba=`) | O que mostra | Fonte (a mesma dos módulos) |
|---|---|---|
| Resultado geral (padrão) | Cartões (faturamento, resultado operacional, custo ADM e lucro), segunda fileira de cartões (custos, impostos e custo de pessoal), "Como o lucro fecha", leitura executiva, evolução no ano, margem operacional, mês a mês, ponte da receita ao lucro e DRE por tipo de custo. Na visão de uma área (sem cliente escolhido), o bloco "Resultado da área: dos contratos ao resultado da área", logo abaixo dos cartões | `/api/resultado-operacional` (receita e pessoal) e `/api/custos-conta` (custos), montados por `montarLinhas` como no Resultado Operacional |
| Por contrato (`contratos`) | Resultado e margem por contrato, curva ABC (Pareto), mês a mês por contrato (mapa de calor), "De onde vem o pessoal de cada contrato" e o demonstrativo do timesheet | Mesmas linhas, só contratos |
| Custo ADM (`adm`) | Custo dos núcleos administrativos: composição do mês, mês a mês por núcleo, custo ADM por categoria, conta a conta de um núcleo, "De onde vem o pessoal dos núcleos ADM", demonstrativo do rateio ADM (com o rateio ligado) e DRE por tipo de custo | Mesmas linhas, só centros administrativos |
| Carteira (`carteira`) | Contratado, medido e saldo a medir por contrato; medição mês a mês | `/api/medicao` (Receita e Medição: pedidos de venda do Senior) |
| Comercial (`comercial`) | **Faturamento por ano de origem do contrato** (de que ano vêm os contratos que faturam e até quando o saldo deles sustenta o faturamento; seção "Comercial: faturamento por ano de origem", abaixo), o painel do módulo Comercial (propostas, taxa de fechamento, propostas por setor, fechado por ano, em andamento, contratos e vencimentos) e o comparativo por ano | `/api/comercial` (painel e cadastro de contratos), `/api/resultado-operacional` (faturamento) e `/api/medicao` (saldo e medição), com as regras do indicador do próprio módulo |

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

Além desses, `aba` escolhe a aba, `ccu` abre a gaveta de um contrato e `det` (com `detm=mes` ou `detm=acum`) abre a gaveta "De onde vem este número" de um cartão (`fat`, `ro`, `adm`, `lucro`, `custo`, `margem`, `pessoal`, `impostos`, `custos`, `impostosTotal`, `pessoalTotal`). O `detp` abre a gaveta já com uma linha do quadro aberta, contrato a contrato (por exemplo `detp=retencoes` no faturamento ou `detp=retidos` nos impostos).

- Valor desconhecido, em outra caixa ou sem permissão volta ao padrão e a tela nunca quebra (por exemplo `vis=engenharia`, `mes=13`, `aba=xyz`, `ccu` que não existe).
- **Os filtros ficam guardados na aba do navegador**: quem sai do Rito e volta encontra a mesma aba, o mesmo período e os mesmos critérios. Se o endereço trouxer filtros, o endereço manda; "Restaurar padrão" limpa o que estava guardado. Nada é gravado no servidor.
- A competência só fica habilitada quando o Senior já trouxe o custo por competência; sem isso vale a data de pagamento. Quem não tem acesso ao custo de pessoal nunca vê o pessoal nos números (a tela avisa) e o filtro "Pessoal" não aparece.
- Cada aba mostra só os filtros que fazem sentido: Resultado geral e Por contrato têm todos; Custo ADM tem período, contratos e critérios; a Carteira só período e contratos; o Comercial não tem barra de filtros.
- O selo "N filtros alterados" lista o que foge do padrão (só do que a pessoa vê) e "Restaurar padrão" limpa tudo. O filtro de contratos é o do Resultado Operacional: quando está ligado, a tela avisa que os números são só dos contratos escolhidos.
- Atalhos de período: "Último mês fechado", "Em andamento" (o mês de hoje, com custos e medição ainda sendo lançados) e "Ano todo".

### Custo por data de pagamento ou por competência

O botão "Custo por" escolhe em que mês cada custo entra. Pela **data de pagamento**, cada parcela cai no mês em que foi paga. Pela **competência**, a compra inteira cai no mês da nota fiscal (vale de 2026 em diante). A receita não muda; muda o mês de cada custo e, por isso, o resultado, o custo ADM e o lucro de cada mês. Os selos "Critérios aplicados" e a legenda dos gráficos dizem qual regime está valendo.

## Como cada número é calculado

- **Faturamento:** a receita dos contratos no mês, a mesma da Receita e Medição: **notas fiscais** (a medição faturada, pelo valor bruto da nota) **+ notas de débito + o medido ainda sem nota**. Na receita líquida (padrão) as **retenções** saem do faturamento; na bruta elas não saem daqui e entram em Impostos. **Retenções** são o que o cliente retém ao pagar a nota fiscal (PIS, COFINS, CSLL, IRRF e ISS): só as notas fiscais têm retenção, a nota de débito não. A gaveta do cartão mostra cada parte e abre cada uma por contrato; a abertura só aparece quando a API a traz e as partes fecham com a receita.
- **Custo de pessoal dos contratos:** folha CLT (com encargos, provisões e pró-labore) e PJ da sede, lançados pelo DP, mais o **timesheet** (o custo de cada pessoa passa para os contratos em que as horas foram aprovadas) e o **rateio ADM** (o custo dos núcleos administrativos dividido entre os contratos). **CLT e PJ somam o pessoal, ao centavo**; as duas partes aparecem na ponte, na gaveta e na tabela "De onde vem o pessoal". Timesheet e rateio ADM só mudam o custo de lugar: somando todos os centros da empresa, o que um centro cede outro recebe e o total não muda.
- **Impostos, cada um no seu lugar:** *Retenções nas notas* (na receita líquida já saem direto do faturamento e o cartão avisa; na **receita bruta** entram aqui, em Impostos); *Impostos dos contratos* (PIS e COFINS pagos pela empresa, contas 165 e 168 do Senior, divididos entre os contratos pela receita bruta de cada mês) e *Impostos da empresa* (IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos sócios, que ficam no ADM Financeiro e entram no Custo ADM). A gaveta "Impostos" mostra os três e o total, e cada linha abre contrato a contrato (os impostos da empresa, núcleo a núcleo).
- **Receita bruta no Rito:** as retenções de cada centro somam ao custo e aos impostos dele (`montarLinhas` com `retencoesComoImposto`); o motor do Resultado Operacional não muda, então resultado operacional, custo ADM e lucro são **iguais** nas duas receitas: a receita bruta é maior e os impostos são maiores pelo mesmo valor das retenções. O Resultado Operacional (módulo) continua com a Bruta dele, sem desconto algum, e o link do Rito para ele abre em receita líquida.
- **Resultado operacional:** faturamento menos custos, impostos dos contratos e pessoal dos contratos, **antes** do custo ADM.
- **Custo ADM:** custos e pessoal dos centros administrativos (estrutura da empresa e ADM de área), mais os impostos da empresa. Com o rateio ADM ligado, o pessoal dos núcleos ADM vai para os contratos e aqui fica o que sobrou nos núcleos; sem o rateio, o custo ADM aparece inteiro.
- **Lucro:** resultado operacional menos custo ADM. É o resultado de **todos** os centros somados, já com os impostos pagos descontados, e fecha ao centavo com o total do Resultado Operacional. Imposto ainda não pago não entra. O lucro não muda com o rateio ADM.
- **Custos, impostos e custo de pessoal (segunda fileira de cartões):** do que o faturamento se faz de resultado e de lucro. São da **empresa inteira** (contratos mais núcleos ADM), com a divisão dentro do cartão ("Nos contratos" e "No ADM"; "Dos contratos" e "Da empresa (ADM)"; "CLT" e "PJ da sede"). **Custos** = custo dos centros sem os impostos e sem o pessoal (as contas a pagar de pessoal fora da folha ficam nos custos, como na DRE por tipo de custo). **Impostos** = os dos contratos (PIS e COFINS divididos pela receita) mais os da empresa no ADM. **Custo de pessoal** = CLT mais PJ, já com o timesheet e o rateio ADM. Numa área ou num cliente os três são só dos contratos. Sem acesso ao pessoal (ou em "Antes do pessoal") o cartão de pessoal some; sem a linha de impostos eles ficam dentro dos custos. Código: `src/lib/rito/partes.ts` (puro; usa os mesmos `resumir` e `somaInformativa` do Resultado Operacional).
- **Como o lucro fecha:** a conta que a diretoria faz com os cartões, no mês e no acumulado do ano: faturamento − custos − impostos − pessoal = lucro, e resultado operacional − custo ADM = lucro (numa área ou num cliente: … = resultado operacional). O resultado de cada coluna é o do cartão, **não é recalculado**; se a conta não fechar (mais de 1 centavo de diferença, a mesma tolerância da conferência) a tela mostra "diferença de R$ …" em vermelho. Cada valor abre "De onde vem este número" (`custos`, `impostosTotal` e `pessoalTotal`); cada abertura fecha ao centavo com o cartão.
- O cartão de resultado operacional mostra o que o compõe nos contratos (faturamento − custos − impostos − pessoal), e o de custo ADM, a divisão entre custos e pessoal dos núcleos e os impostos da empresa.
- **Ponte e DRE por tipo de custo:** a ponte "da receita ao lucro" (`src/lib/rito/ponte.ts`) usa o mesmo `resumir` do Resultado Operacional em cada passo (receita, retenções, receita líquida, custos, impostos dos contratos, pessoal em CLT e PJ da sede, resultado operacional, custo ADM em núcleos e impostos da empresa, lucro); cada passo com valor próprio abre a gaveta. Na receita bruta a ponte não tem o passo das retenções: elas entram no passo Impostos (partes "Retenções nas notas" e "Impostos dos contratos"). A DRE abre o resultado nos tipos de conta do Senior, mês a mês, e a última linha é o mesmo número dos cartões.
- **Comparações (sem meta digitada):** a linha tracejada dos gráficos é a média mensal do ano até o mês de referência; os cartões comparam com o mês anterior e com o mesmo mês do ano anterior. O ano anterior só existe de 2027 em diante, porque a competência e o custo de pessoal do Senior só são confiáveis a partir de 2026.
- **Acumulado:** de janeiro até o mês de referência. O mês em andamento aparece hachurado e só entra no acumulado se for o mês de referência. Como os custos dele ainda não estão completos, a margem do mês em andamento aparece como "sem dado" nos gráficos.
- **Por área:** Engenharia e Ambiental mostram faturamento, resultado operacional e margem e, sem cliente escolhido, o bloco "Resultado da área: dos contratos ao resultado da área" (resultado dos contratos, menos o ADM da área, igual ao resultado da área; é a mesma conta da linha "Resultado da área" do Resultado Operacional, mês a mês e com os núcleos que formam o ADM da área). Custo ADM e lucro são da empresa. Contrato sem área no cadastro entra na empresa, mas não nas áreas (a tela avisa).
- **Carteira:** contratado, medido e saldo são os da Receita e Medição. A cobertura em meses é o saldo a medir dividido pela média dos últimos 3 meses medidos; é uma conta simples, não um prazo contratual.
- **Comercial:** taxa de fechamento = valor ganho ÷ valor apresentado, contra a meta do módulo. Aditivos, cotações e propostas não enviadas ficam fora do valor apresentado, como no módulo.

## De onde vem este número (gaveta de composição)

Clicar num cartão (faturamento, resultado operacional, custo ADM, lucro, custos, impostos ou custo de pessoal), num passo da ponte, numa célula do mês a mês ou numa resposta da leitura executiva abre a gaveta com a conta, **só do mês** ou **acumulada no ano** (`detm`). Cada gaveta mostra o valor, as partes que o formam (por natureza, por contrato ou por centro, conforme o número) e o rodapé "A soma das partes é igual ao número da tela, ao centavo". Cada parte com abertura própria expande: por exemplo, o pessoal abre em CLT e PJ e, em cada um, em lançado nos contratos, rateio ADM e timesheet. Fecha no ✕, clicando fora ou com Esc.

A **leitura executiva** responde, em frases curtas, como foi o mês e contra o que se compara; cada resposta tem o botão "Ver a conta", que abre a tabela que a sustenta (as mesmas contas do cartão e do Resultado Operacional acumulado). Nenhuma frase aparece sem a conta atrás dela. "O que mais mudou de um mês para o outro" (no fim de Resultado geral, Por contrato e Custo ADM) lista, em contas e em contratos (ou núcleos, no Custo ADM), o que mais subiu e o que mais caiu contra o mês anterior, e cada linha abre o contrato ou a composição do número.

## De onde vem o pessoal: tabela e demonstrativos

- **Tabela "De onde vem o pessoal de cada contrato"** (aba Por contrato) e **"…dos núcleos ADM"** (aba Custo ADM): para cada centro, pessoas lançadas, timesheet, custo do centro, rateio ADM e pessoal no Resultado, com a abertura "Dele, CLT" e "Dele, PJ". O total é o do cartão de pessoal e a linha de fechamento mostra que, somando todos os centros, timesheet e rateio ADM dão zero. Sem o rateio ADM ligado (`rad=0`) a coluna do rateio some.
- **Demonstrativo "Como o custo de pessoal foi dividido entre os contratos"** (`DemonstrativosDePessoal`): o timesheet **pessoa a pessoa** (horas aprovadas, horas e percentual de cada destino e valor, com a coluna "Fecha?" que confere cada pessoa: horas ao minuto e valores ao centavo; detalhes em `docs/timesheet.md`) e **contrato a contrato** (`src/lib/timesheet/porContrato.ts`, a mesma conta da tela Custo de pessoal, com as horas de cada contrato), e o **rateio ADM** (quanto de cada núcleo foi para cada contrato). Em Por contrato aparece sempre que o pessoal está liberado (a aba "Rateio ADM" só existe com o rateio ligado); em Custo ADM aparece só com o rateio ligado, porque sem ele não há divisão a explicar.
- A abertura em CLT e PJ usa o campo opcional `pj` (`lancado`, `timesheet`, `rateioAdm`) que `/api/resultado-operacional` devolve em cada centro. É um campo **aditivo**: quando a API não o traz, a tela mostra só o total do pessoal, sem quebrar.

## Conferência com o Resultado Operacional

A faixa "Confere com o Resultado Operacional e fecha com os totais" refaz, na própria tela, a conta do Resultado Operacional sobre as **mesmas linhas, com os mesmos critérios e o mesmo período**, e compara com o que o Rito mostra (`src/lib/rito/conferencia.ts`). O Rito soma mês a mês e o Resultado Operacional soma o período de uma vez; por isso a tolerância é de **R$ 0,015**: um centavo é arredondamento, dois centavos ou mais é diferença de verdade e a tela avisa em vez de mostrar número errado. O botão "Ver a conferência número a número" lista cada item e leva ao Resultado Operacional com os mesmos critérios e o mesmo período.

- **Empresa:** faturamento, resultado operacional, custo ADM e lucro.
- **Área:** faturamento, resultado operacional, ADM da área e resultado da área; o resultado da área é o da linha "Resultado da área" do Resultado Operacional, e o resultado dos contratos é o da linha "Total dos contratos".
- **Cliente:** só faturamento e resultado operacional (o ADM e o lucro são da empresa).
- **Divisões que não mudam o total** (`src/lib/rito/fechamento.ts`): timesheet e rateio ADM (de CLT e de PJ) e impostos. Para cada uma, a faixa põe lado a lado o que os centros receberam e o que cederam (ou o lançado no Senior e o dividido entre contratos e ADM) e mostra a diferença em centavos: dividir não cria nem faz sumir dinheiro. Só vale com todos os centros da empresa; com o filtro de contratos ligado a API traz só parte deles e a faixa avisa.

## Gaveta do contrato

Clicar no nome do contrato (em Por contrato, na Carteira ou no bloco de origem dos contratos da aba Comercial) abre a ficha e a DRE do contrato, mês a mês, nos critérios da tela e no período de janeiro ao mês de referência. É a mesma gaveta do Resultado Operacional. O endereço guarda o contrato (`?ccu=`), então a gaveta abre direto pelo link.

- Com 210 e 230 juntos, tanto o 210 quanto o 230 abrem a linha "210 + 230"; separados, cada um abre o seu.
- Centro administrativo ou código que não existe: nenhuma gaveta.
- Fecha no ✕, clicando fora ou com Esc. Se houver outro diálogo aberto por cima (origem do número, lançamentos da conta), o Esc fecha só esse.

## Comercial: faturamento por ano de origem do contrato

Primeiro bloco da aba Comercial (`src/lib/rito/safra.ts` e `src/components/rito/SafraDoFaturamento.tsx`). Responde a duas perguntas: **de que ano vêm os contratos que fazem o faturamento da empresa** e **até quando o saldo deles ainda sustenta o faturamento**. É sempre da empresa inteira: os filtros de área e de cliente do Resultado não se aplicam (a tela avisa). O período é o do Rito (ano e mês de referência) e se escolhe no próprio bloco.

- **Faturamento:** o do Resultado geral (receita dos centros de contrato, líquida das retenções ou bruta, de janeiro ao mês de referência), dividido por contrato e somado por ano de origem. A soma dos anos fecha com o faturamento do Resultado geral, ao centavo, e a tela diz isso (ou mostra a diferença).
- **Ano de origem:** o ano da assinatura do contrato **inicial**; aditivo não muda o ano, só estende o prazo. Vale a data do contrato inicial no cadastro do módulo Comercial; para o contrato que não está lá, o início dele no Senior (`inicio` na `/api/medicao`); sem nenhuma das duas, "Sem data de início". A tela diz, contrato a contrato, qual fonte valeu.
- **Ligação com o cadastro:** a sigla do cliente (as palavras do começo do nome do centro de custo) tem que estar na identificação do cadastro **e** ao menos um número de contrato tem que ser igual (3 ou mais dígitos, sem anos de 2000 a 2099 e sem o número que vem depois de "OS"). Sem ligação segura, o contrato fica com o início do Senior. Vários cadastros com o mesmo número (um por unidade) se separam pelas palavras soltas do nome (por exemplo, a sigla da unidade no fim do nome do centro de custo). Centro que junta mais de um contrato vale pelo mais antigo.
- **Até quando:** saldo a medir (contratado menos medido) dividido pela média dos últimos 3 meses medidos, a mesma conta da aba Carteira. O saldo é distribuído mês a mês a partir do mês seguinte ao atual e **para no prazo do contrato** (a vigência mais distante entre o inicial e os aditivos, no cadastro); o que passa do prazo aparece à parte ("passam do prazo") e o contrato com prazo vencido que continua medindo é avisado. Saldo que dura mais de 10 anos no ritmo atual fica sem data ("mais de 10 anos"). É uma estimativa simples, no ritmo de hoje: não prevê novos contratos nem aditivos.
- **Conciliação do saldo:** "no gráfico" + "sem medição recente" + "passa do prazo" − "medido acima do contratado" = saldo a medir da Carteira, ao centavo.
- **Gráficos:** faturamento mês a mês por ano de origem (faixas de idade em azul, da mais escura, a mais antiga, à mais clara; cinza para "sem data") e medição prevista por ano civil.
- **Gaveta e Excel:** o nome do contrato abre a gaveta do contrato; "Exportar Excel" gera a aba "Origem dos contratos", uma linha por contrato.
- **Acesso:** precisa da Receita e Medição (sem ela o bloco mostra o aviso dentro dele e o resto do Comercial continua) e do módulo Comercial (o cadastro).

## Excel

O botão "Exportar Excel" do topo gera as abas Resultado geral, Por contrato e Custo ADM, com os mesmos critérios da tela (escritos na observação da planilha); a Carteira e o bloco de origem dos contratos (aba Comercial; aba "Origem dos contratos") têm o próprio botão. Na visão da empresa vão faturamento, resultado operacional, margem, custo ADM e lucro, mês a mês, com média e acumulado; nas visões por área e por cliente, faturamento, resultado operacional e margem. O mês em andamento leva asterisco no título (`dez/26*`), com a explicação na observação, porque os custos dele ainda não estão completos.

## P0

O P0 **não aparece no Rito** (nem como bloco, nem como comparativo): ele é um complemento da análise de custo e de receita de poucos contratos e fica nas telas Custos e Receita e Medição. O Rito não lê `/api/p0`.

## Acesso

- Módulo `rito_gestao`, **restrito**: administradores entram; os demais só com liberação individual no painel de acessos. É só consulta, sem nível de edição.
- Cada aba usa as mesmas rotas dos módulos de origem e respeita os acessos deles. Quem não tem acesso a um módulo vê o aviso de falta de acesso naquela aba (por exemplo, o Comercial). Ao liberar o Rito para quem não é administrador, liberar também os módulos de origem e, se for o caso, o Custo de pessoal: sem ele, o resultado, o custo ADM e o lucro aparecem sem a folha e a tela avisa.

## O que não foi replicado

Do relatório antigo da Plataforma, não têm origem no app e ficaram de fora: o faturamento por origem (L × P), o custo de participação em propostas, o **Comercial – Licitação** (o módulo Comercial não tem licitações), o **Projetado** e a **Meta** (vinham zerados), o lucro dos anos anteriores a 2026 e o comparativo com 2025 (o custo de pessoal e a competência do Senior só são confiáveis de 2026 em diante) e o timesheet em **horas** por pessoa (o demonstrativo do Rito mostra valor e percentual). A Previsão do app é de **pagamentos** (custo), não de receita; por isso não foi usada como comparação.

## Reverter

O módulo não grava nada (sem tabela nova, sem configuração no banco). Para desfazer, reverter o merge do PR; não há dado para limpar.

## Testes

`tests/rito-gestao.test.ts` (incluído em `npm run test:financeiro`). Todos os dados de teste são inventados e os valores esperados foram calculados à mão, não copiados da saída do código:

- **Cálculos:** realizado por área e empresa (a soma das áreas fecha com a empresa ao centavo), lucro igual ao do Resultado Operacional, resumo de um número (mês, acumulado, média, mês anterior), margem, por contrato, curva ABC, custo ADM por núcleo, resultado da área com o ADM da área, carteira, medição por mês, cobertura e comparativo comercial por ano.
- **Filtros:** leitura dos parâmetros (padrões, valores inválidos, sem permissão), selo de filtros alterados, filtros guardados na aba (endereço manda, texto guardado inválido ignorado) e o endereço do Resultado Operacional, com a ida e volta das 576 combinações de critérios.
- **Texto do período e título do mês na planilha:** "janeiro" sem repetição e asterisco só no mês em andamento.
- **Conferência e fechamento:** um centavo bate, dois centavos não; o número errado é apontado só onde diverge; área e cliente só com contratos; cada divisão (timesheet, rateio ADM em CLT e PJ, impostos) fecha entre as duas pontas.
- **Ponte da receita ao lucro:** receita líquida e bruta, sem pessoal, com imposto e sem receita; pessoal em CLT e PJ da sede; custo ADM em núcleos e impostos da empresa.
- **Receita bruta e linhas que abrem:** na bruta as retenções entram nos impostos do cartão, da ponte, da composição e dos quadros, e o resultado operacional e o lucro ficam iguais aos da líquida; a abertura do faturamento (notas fiscais, notas de débito, medido sem nota) fecha com a receita e some quando a API não a traz; cada linha do quadro abre contrato a contrato e o que abre soma, ao centavo, o valor da linha (também contra o mês anterior e a média, mesmo com centavos soltos).
- **Custos, impostos e pessoal:** a conta fecha ao centavo com o lucro, o resultado operacional e o custo ADM do realizado, mês a mês e no acumulado, em todos os critérios (receita líquida e bruta, com e sem pessoal); as gavetas dos três cartões fecham com o número do cartão; sem a linha de impostos, sem a abertura do PJ, área sem ADM, ADM com receita lançada e sem dado; a diferença de 1 ou 2 centavos é apontada.
- **Pessoal:** pessoas lançadas + timesheet = custo do centro; + rateio ADM = pessoal no Resultado; CLT + PJ = pessoal; timesheet pessoa a pessoa igual ao contrato a contrato; rateio ADM em centavos exatos; horas do timesheet (`tests/timesheet-horas.test.ts`): as horas dos destinos somam as horas aprovadas ao minuto, o percentual é o das horas e CLT e PJ da mesma pessoa contam as horas uma vez.
- **Gaveta:** abrir pelo CCU (210 e 230, centro administrativo, código desconhecido) e o período até o mês de referência; composição que fecha com o número da tela em cada cartão, no mês e no acumulado.
- **Variações e leitura executiva:** o que mais subiu e caiu (contas e contratos), com a soma das partes igual à variação, e frases da leitura que sempre trazem a conta atrás.
- **Gráficos:** trechos com buracos, curva suave sem picos inventados, escala com o zero, mês mais próximo do cursor, cantos arredondados e número curto do eixo.
- **Acesso ao módulo** `rito_gestao`.
- **Origem dos contratos** (`tests/rito-safra.test.ts`, também em `npm run test:financeiro`): ligação do cadastro com o centro de custo (número do contrato sem ano e sem o da OS, sigla do cliente inteira, várias unidades com o mesmo número), ano de origem (cadastro, início do Senior, sem data), "até quando" (saldo no ritmo, limitado pelo prazo, prazo vencido, saldo esgotado ou negativo, 120 e 121 meses e, em mais de 300 combinações, a agenda mais o que passa do prazo igual ao saldo ao centavo), faturamento por ano de origem igual ao do Resultado geral, ao centavo (bruto e líquido), dois contratos do Senior no mesmo centro, conciliação do saldo e faixas de idade dos gráficos, mais os cenários de falha (sem cadastro, sem carteira, receita mais curta que os meses).

A conta com os **números reais** não está nos testes (o repositório é público): ela é feita pela própria faixa de conferência na tela, contra o Resultado Operacional, no mesmo período e com os mesmos critérios.