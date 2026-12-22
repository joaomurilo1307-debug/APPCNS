# Ponte com o Painel do Nucleo de Inovacao

Integracao de sistema para sistema entre o Painel do Nucleo de Inovacao (Artifact do claude.ai) e o modulo de Projetos. O painel decide o que entra e em que ordem (horizonte, prioridade); o app executa (tarefas, andamento).

## Seguranca

- Sem sessao: cabecalho `x-inovacao-key`, comparado em tempo constante com `INOVACAO_API_KEY`.
- **Sem `INOVACAO_API_KEY` no servidor, as tres rotas respondem 401: a ponte nasce desligada.** Para desligar de novo, remova a variavel.
- Se a chave existe mas falta alguma variavel obrigatoria, responde 503 listando os nomes que faltam (nunca os valores).
- Nao existe rota para apagar projeto, editar tarefa existente ou ampliar acesso. A unica concessao de acesso e' a do responsavel, ao criar.

## Variaveis de ambiente (so' no servidor; o repositorio e' publico)

| Variavel | Obrigatoria | O que e' |
|---|---|---|
| `INOVACAO_API_KEY` | sim | chave compartilhada com o executor |
| `INOVACAO_CODCCU` | sim | centro de custo (contrato, administrativo ou proposta) dos projetos criados |
| `INOVACAO_TEAM_ID` | sim | id da equipe que recebe os projetos |
| `INOVACAO_OWNER_EMAIL` | sim | e-mail do usuario ativo que consta como dono dos projetos |
| `INOVACAO_NUCLEO_ID` | nao | id do nucleo ao qual os projetos sao associados |

## Rotas

- `POST /api/integracoes/inovacao/projetos` — cria o projeto. Idempotente por `origem` (`inovacao:<id>`): repetir devolve o projeto existente (`jaExistia: true`). Corpo: `origem`, `nome`, `descricao?`, `horizonte?` (H1/H2/H3), `status?`, `prazo?` (AAAA-MM-DD), `responsavelEmail?`, `primeiraTarefa? { titulo, data? }`. Responsavel sem usuario ativo: cria sem ele e avisa em `avisos`.
- `GET /api/integracoes/inovacao/projetos?origens=a,b,c` — so' leitura: status, horizonte, prazo, tarefas (total, feitas, fazendo, bloqueadas, atrasadas, percentual) e a ultima atualizacao de saude.
- `PATCH /api/integracoes/inovacao/projetos/{origem}` — so' `horizonte` e `standby` (true = PAUSADO; false = volta para EM_ANDAMENTO ou PLANEJADO). Projeto CONCLUIDO nao e' alterado (409).

## Banco

Coluna nova e opcional em `Project`: `origemExterna String? @unique`. Aditiva: o `prisma db push` do boot a cria sem tocar nos dados.

## Rollback

Remover `INOVACAO_API_KEY` desliga a ponte na hora. Reverter o merge desfaz o codigo; a coluna nula pode ficar. Projetos criados pela ponte sao projetos comuns do app.
