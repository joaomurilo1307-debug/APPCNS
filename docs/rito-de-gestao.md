# Rito de Gestão

Tela `/rito-de-gestao` do app (módulo `rito_gestao`). Mostra para a diretoria, **nos gráficos que a Plataforma de Gestão já usava**, os números que os módulos **Contratos**, **Financeiro** e **Comercial** já têm. É só consulta: **nada é digitado aqui e nada vem de planilha**. Os dados chegam do Senior pelas mesmas rotinas desses módulos.

## Abas e de onde vem cada número

| Aba | O que mostra | Fonte (a mesma dos módulos) |
|---|---|---|
| Resultado geral | Faturamento, resultado operacional, custo ADM e lucro: cartões, quatro gráficos mês a mês e tabela com acumulado e média | `/api/resultado-operacional` (receita e pessoal) e `/api/custos-conta` (custos), montados por `montarLinhas` como no Resultado Operacional |
| Por contrato | Resultado de cada contrato mês a mês (mapa de calor), curva ABC (Pareto) e margem | Mesmas linhas, só contratos |
| Custo ADM | Custo dos núcleos administrativos: composição do mês e mês a mês | Mesmas linhas, só centros administrativos |
| Carteira | Contratado, medido e saldo a medir por contrato; medição mês a mês | `/api/medicao` (Receita e Medição: pedidos de venda do Senior) |
| Comercial | Painel do módulo Comercial (propostas, taxa de fechamento, contratos e vencimentos) e comparativo por ano | `/api/comercial`, com as regras do indicador do próprio módulo |

## Como cada número é calculado

- **Faturamento:** receita dos contratos no mês, líquida das retenções (padrão) ou bruta.
- **Resultado operacional:** faturamento menos custos e pessoal dos contratos, **antes** do custo ADM. Os impostos da empresa entram nos contratos (PIS e COFINS pela receita), como no Resultado Operacional.
- **Custo ADM:** custos e pessoal dos centros administrativos (estrutura da empresa e ADM de área), mais os impostos que ficam neles. Não é dividido entre os contratos.
- **Lucro:** resultado operacional menos custo ADM. É o resultado de **todos** os centros somados e fecha ao centavo com o total do Resultado Operacional.
- **Comparações (sem meta digitada):** a linha tracejada dos gráficos é a média mensal do ano até o mês de referência; os cartões comparam com o mês anterior e com o mesmo mês do ano anterior. O ano anterior só existe de 2027 em diante, porque a competência e o custo de pessoal do Senior só são confiáveis a partir de 2026.
- **Acumulado:** de janeiro até o mês de referência. O mês em andamento aparece hachurado e só entra no acumulado se for o mês de referência.
- **Por área:** Engenharia e Ambiental mostram faturamento, resultado operacional e margem. Custo ADM e lucro são da empresa. Contrato sem área no cadastro entra na empresa, mas não nas áreas (a tela avisa).
- **Carteira:** contratado, medido e saldo são os da Receita e Medição. A cobertura em meses é o saldo a medir dividido pela média dos últimos 3 meses medidos; é uma conta simples, não um prazo contratual.
- **Comercial:** taxa de fechamento = valor ganho ÷ valor apresentado, contra a meta do módulo. Aditivos, cotações e propostas não enviadas ficam fora do valor apresentado, como no módulo.

## Filtros

Ano e mês de referência (o padrão é o último mês fechado e, com pessoal, até onde a folha está carregada), área, receita líquida ou bruta e custo por pagamento ou competência. Cada aba mostra só os filtros que fazem sentido para ela. O Excel do topo exporta as abas Resultado geral, Por contrato e Custo ADM; a Carteira tem o próprio botão.

## Acesso

- Módulo `rito_gestao`, **restrito**: administradores entram; os demais só com liberação individual no painel de acessos. É só consulta, sem nível de edição.
- Cada aba usa as mesmas rotas dos módulos de origem e respeita os acessos deles. Quem não tem acesso a um módulo vê o aviso de falta de acesso naquela aba (por exemplo, o Comercial). Ao liberar o Rito para quem não é administrador, liberar também os módulos de origem e, se for o caso, o Custo de pessoal: sem ele, o resultado, o custo ADM e o lucro aparecem sem a folha e a tela avisa.

## O que não foi replicado

Dois quadros da Plataforma não têm dado correspondente no app e ficaram de fora: o faturamento por origem (L × P) e o custo de participação em propostas. A Previsão do app é de **pagamentos** (custo), não de receita, e o P0 só existe para alguns contratos; por isso nenhum dos dois foi usado como comparação.

## Reverter

O módulo não grava nada (sem tabela nova, sem configuração no banco). Para desfazer, reverter o merge do PR; não há dado para limpar.

## Testes

`tests/rito-gestao.test.ts` (incluído em `npm run test:financeiro`): realizado por área e empresa, lucro igual ao do Resultado Operacional ao centavo, resumo de um número (mês, acumulado, média, mês anterior), margem, por contrato, curva ABC, custo ADM por núcleo, carteira (resumo, medição por mês, média e cobertura), comparativo comercial por ano e acesso ao módulo. Todos os dados de teste são inventados.
