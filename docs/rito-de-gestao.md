# Rito de Gestão

Tela `/rito-de-gestao` (menu Financeiro): faturamento, resultado operacional, custo ADM e lucro contra as metas do ano, por área e por contrato. Inspirada nos painéis da planilha "Plataforma de Gestão" da diretoria, mas com os números vindos do próprio sistema (nada é digitado, só as metas).

## Quem acessa

Módulo `rito_gestao` (grupo Contratos), **restrito**: entram os administradores e quem receber a liberação em Usuários > acessos. O nível **Editar** grava as metas; o nível **Ver** só consulta. Sem o acesso ao custo de pessoal a tela avisa que resultado, custo ADM e lucro aparecem sem a folha.

## De onde vêm os números

Os mesmos motores do Resultado Operacional (`/api/resultado-operacional` e `/api/custos-conta`, montados por `montarLinhas` e `juntarCentros`). A diferença: o custo dos núcleos ADM **não** é dividido entre os contratos (`rateioAdmNosContratos: false`), para que o custo ADM apareça separado.

| Número | Definição |
|---|---|
| Faturamento | receita dos contratos no mês, líquida das retenções (padrão) ou bruta |
| Resultado operacional | faturamento menos custos e pessoal dos contratos, antes do custo ADM (impostos da empresa nos contratos, como no Resultado Operacional) |
| Custo ADM | custos e pessoal dos centros administrativos, inclusive o ADM de área |
| Lucro | resultado operacional menos custo ADM = resultado de todos os centros (igual ao total da empresa no Resultado Operacional, ao centavo) |

Contrato sem área no cadastro entra na empresa, mas não em Engenharia nem em Ambiental (a tela avisa). Comparação com o ano anterior só aparece quando o mês do ano anterior existe na base e o ano anterior é 2026 ou depois.

## Metas

Uma ficha por ano em `Configuracao` (chave `rito_gestao:metas:<ano>`, JSON): faturamento e margem operacional de cada área (Engenharia, Ambiental) e custo ADM da empresa, mês a mês. O resultado operacional da meta é faturamento x margem; o lucro da meta é o resultado operacional da meta menos o custo ADM. Nenhum valor de meta mora no código: a diretoria digita na aba Metas. Não há mudança de schema.

## Endpoints

- `GET /api/rito-de-gestao/metas?ano=AAAA`: metas gravadas (ou vazias) e se a pessoa pode editar. Exige o módulo.
- `PUT /api/rito-de-gestao/metas`: grava as metas do ano (valida 12 meses, valores não negativos, margem entre -100% e 100%). Exige o nível Editar e registra auditoria (`rito_gestao.metas.gravar`).

## Código

- `src/lib/rito/metas.ts` e `src/lib/rito/calculos.ts`: regras puras (validação, derivação das metas, realizado por área, atingimento, curva ABC, composição do custo ADM).
- `src/components/rito/`: tela e componentes. `src/app/(app)/rito-de-gestao/` e `src/app/api/rito-de-gestao/metas/`: página e API.
- `tests/rito-gestao.test.ts`: roda no `test:financeiro` (dados inventados).

## Reverter

Reverter o merge do PR retira a tela e a API. As metas gravadas ficam em `Configuracao` e não afetam nada (podem ser apagadas pela chave, se quiserem).
