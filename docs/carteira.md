# Carteira de projetos (Núcleo de Inovação)

Módulo dentro de **Projetos e Gestão** (`/carteira`, logo abaixo de "Projetos") para controlar o portfólio do Núcleo: o que existe, em que horizonte está, quem é o responsável, qual o próximo passo, qual o prazo, o que precisa para andar, e a ligação com o projeto do app quando ele já existe (ou for criado dali).

O **item** da carteira guarda a decisão de portfólio. O **andamento de verdade** continua no projeto do app: quando o item está ligado a um projeto, a situação (em andamento, pausado, concluído, atrasado, bloqueado) é **lida do projeto**, nunca copiada.

## Acesso

- Módulo **restrito** `carteira` (grupo "Projetos e Gestão"), igual ao Comercial: só ADMIN e quem for liberado em Usuários > Acesso. Sem liberação, nem o menu aparece.
- **EDITAR** altera tudo; **VER** só consulta.
- **Importar** e **Padrões** são só do ADMIN.
- Projetos são particulares: o andamento de um projeto ligado só aparece para quem **pode ver o projeto**; para os demais o cartão mostra "projeto ligado, sem acesso ao andamento".

## Telas

| Aba | Para quê |
|---|---|
| Hoje | Números do portfólio, pendências que pedem ação (cada uma abre a aba Ações já filtrada), horizontes, próximas datas e atividade recente. |
| Pirâmide e horizontes | Os itens por horizonte (H1 agora, H2 próximos, H3 futuro). Arrastar o cartão para outra faixa muda o horizonte. Faixa "Sem horizonte" para triagem. |
| Prioridades | Quadro Alta/Média/Baixa (arrastar), critérios (impacto, urgência, esforço, risco, com pontuação e sugestão) e matriz impacto × esforço. |
| Ações | Tabela de trabalho com edição na própria linha: horizonte, prioridade, responsável, próximo passo, para quando, prazo e o que precisa. Funil de pendências por cima. |
| Projetos no app | "Para levar" (ativos do tipo projeto sem projeto) e "Ligados" (com andamento lido do projeto). Ações: Virar projeto, Vincular a projeto existente, Abrir no app, Desvincular. |

Clicar em um item abre a **gaveta** com todos os campos, a atualização da semana e o histórico.

## Regras

- Ativo = tem horizonte, não está em dúvida, não está em stand by, não está concluído nem arquivado.
- Pontuação = `round((40·impacto + 30·urgência + 15·risco + 15·(6 − esforço)) / 5)`; sugestão Alta a partir de 70, Média a partir de 50, senão Baixa. Só vale com os quatro critérios.
- Não existe exclusão: o item é **arquivado** (lixeira) e pode ser restaurado.
- Todo campo alterado vai para o histórico (quem, quando, de, para).
- **Virar projeto** segue as mesmas regras de `POST /api/projects` (centro de custo obrigatório, contrato acompanhado, equipe que a pessoa gere, núcleo que a pessoa gere) e cria projeto + ligação na mesma transação. Dono do projeto = responsável do item (se puder), senão quem clicou. Nunca altera um projeto que já existe.
- **Vincular** só oferece projetos que a pessoa vê e que ainda não estão em outro item, com sugestão por semelhança de nome. **Desvincular** remove só a ligação.
- Padrões do "Virar projeto" (centro de custo, equipe, núcleo) ficam no banco (`Configuracao`, chave `carteira.padroes`), nunca no código.

## Importar (carga inicial)

ADMIN envia o arquivo exportado da Central do Núcleo (lista JSON, objeto `{ items, conceitos }` ou um item por linha). A tela primeiro **simula** (nada é gravado), mostra o que entraria, os avisos e pede para ligar cada responsável da Central a uma pessoa do app. Só então **grava**.

- Idempotente: cada item guarda `origem = central:<id>`; importar de novo não duplica nem sobrescreve edição.
- Campos da Central sem coluna aqui (sprint, horas, tarefas…) vão para `extra` (JSON), sem perda.
- Os conceitos (Cartilha) são ignorados na Fase 1.

## Banco

Só tabelas **novas** (aditivo): `CarteiraItem` e `CarteiraRegistro`, mais as relações de volta em `User` e `Project`. Nenhuma tabela ou coluna existente muda.

## Testes

`tests/carteira.test.ts` (regras puras: estado do item, funil, pontuação, validação, histórico, ligação com projeto, leitura do arquivo da Central), incluído no `test:financeiro`.

## Rollback

1. Exportar a cópia da carteira (Importar > Exportar cópia, ou `GET /api/carteira/exportar`, só ADMIN).
2. Reverter o merge do PR.

Atenção: o entrypoint roda `prisma db push --accept-data-loss`; sem os modelos no schema, o próximo deploy **remove as tabelas da Carteira**. Por isso a cópia vem antes.
