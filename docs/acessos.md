# Acessos: módulos, telas e a tela Usuários > Acesso

A regra de quem entra em cada tela fica num lugar só: `src/lib/acesso/catalogo.ts` (puro, sem banco). O menu, as páginas (`exigirModulo`) e as rotas
(`negarSemModulo`) usam as mesmas funções. A tela **Usuários > Acesso** (`src/components/usuarios/PainelAcesso.tsx`) só mostra o catálogo e grava as exceções
de cada pessoa (tabela `AcessoModulo`).

## Regra (`moduloPermitido`)
1. **ADMIN** entra em tudo, menos nos módulos **exclusivos** (Custo de pessoal e PJs), que exigem liberação gravada até para administrador.
2. Administração (Usuários, Usuários do Senior) é só do ADMIN.
3. Se há liberação ou bloqueio gravado para a pessoa naquele módulo, vale ele.
4. Módulo **restrito** sem liberação: fechado, qualquer que seja o papel (financeiro de pagamento, Aprovações de OC, Inventário).
5. Módulo comum sem liberação: vale o padrão do papel.

Nível: **Só ver** ou **Editar**. ADMIN sempre edita; quem não tem nível gravado segue o padrão do papel (Visualizador só vê).

## Telas que nasceram de outro módulo (`origem`)
Resultado operacional, Pagamentos realizados, Aprovadores por centro de custo e Aprovações de requisição apareciam no menu mas dividiam a chave de outro módulo, então
não dava para bloquear só elas. Agora têm chave própria:

| Tela | Origem | Sem nada gravado |
|---|---|---|
| Resultado operacional | Receita e medição | entra quem entra na origem |
| Pagamentos realizados | Programação de pagamento | idem |
| Aprovadores por centro de custo | Aprovações de OC (as da pessoa ou todas) | idem |
| Aprovações de requisição | Aprovações de OC (as da pessoa ou todas) | idem |

- **Ninguém ganha nem perde acesso** quando a tela ganha chave: quem entrava pela origem continua entrando.
- **Bloquear só a tela**: o bloqueio gravado fecha a tela (página, item do menu e, nas rotas que só ela usa, os dados). A origem continua aberta.
- **Liberar sem a origem não vale**: a tela mostra dados da origem. O painel avisa em âmbar "Não vale sozinha: libere também ...".
- As rotas compartilhadas com outras telas (`/api/resultado-operacional`, `/api/titulos-pagar`) seguem pelos módulos de dados; só a tela e o menu fecham.

## Custo de pessoal e PJs
Grupo `pessoal`, módulos exclusivos. O painel tem o quadro **Custo de pessoal (remuneração)**, que continua ativo mesmo quando a pessoa é administrador.
Cada abertura de folha fica na auditoria. Antes de 17/12/2026 o painel não mostrava esse grupo e a liberação só saía por seed ou por chamada direta à API.

## Inventário de equipamentos e licenças
Módulo restrito desde 17/12/2026 (a página `/inventario` e `/api/inventario/listar` só liam a sessão: qualquer pessoa logada abria e via nome, e-mail e máquinas de todos).
Não está no menu; abre pelo endereço.

## Diário de Obra SVPM
Módulo próprio desde 17/12/2026 (grupo `obras`, quadro "Módulo Diário de Obra SVPM" no painel, cartão próprio na tela inicial). Não é restrito: segue o papel
(todos menos Cliente; Visualizador só consulta). O admin pode bloquear ou deixar "Só ver" por pessoa. Telas e rotas: `/diario-obra-svpm` e `/api/diario-obra-svpm/*`.

## Para acrescentar uma tela nova
1. Entrada em `MODULOS` (e em `ModuloId`); se a tela usa dados de outro módulo, preencher `origem`.
2. `layout.tsx` da pasta com `await exigirModulo("<id>")` e, nas rotas só dela, `negarSemModulo(user, "<id>")`.
3. Item do menu em `Sidebar.tsx` apontando para o id.
4. Perfis prontos (`PERFIS_PRONTOS`): quem tem a origem tem a tela.
5. Grupo novo: incluir em `BLOCOS_DO_PAINEL`. `tests/acesso-telas.test.ts` falha se algum grupo ficar fora do painel.

## Reverter
Reverter o merge no `master` (esperar os dois builds e rodar o `update` do projeto). Nada é migrado: as linhas de `AcessoModulo` existentes continuam valendo, e as telas com
origem voltam a seguir a origem.
