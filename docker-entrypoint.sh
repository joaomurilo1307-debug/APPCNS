#!/bin/sh
set -e

echo "Aplicando schema no banco..."
npx prisma db push --skip-generate --accept-data-loss

if [ "$RUN_SEED" = "true" ]; then
  echo "Rodando seed..."
  npx tsx prisma/seed.ts || true
fi

if [ "$RUN_SEED_SENIOR" = "true" ]; then
  echo "Rodando seed Senior (equipes por centro de custo)..."
  npx tsx prisma/seed-senior-teams.ts || true
fi

if [ "$RUN_FIX_NOMES" = "true" ]; then
  echo "Normalizando caixa dos nomes de usuario..."
  npx tsx prisma/fix-nomes-caixa.ts || true
fi

if [ "$RUN_SEED_CONTRATOS" = "true" ]; then
  echo "Substituindo projetos antigos pelos contratos ativos do Senior..."
  npx tsx prisma/seed-contratos-projetos.ts || true
fi

if [ "$RUN_BACKFILL_CODCCU" = "true" ]; then
  echo "Preenchendo Team.codccu a partir do nome das equipes..."
  npx tsx prisma/backfill-codccu-teams.ts || true
fi

if [ "$RUN_MERGE_FIN" = "true" ]; then
  echo "Fundindo Analise e Estrategia dentro de Financeiro (equipe + nucleo)..."
  npx tsx prisma/merge-financeiro-analise.ts || true
fi

if [ "$RUN_SEED_NUCLEOS" = "true" ]; then
  echo "Reestruturando nucleos (setores ADM + Engenharia Ambiental/Civil)..."
  npx tsx prisma/seed-nucleos-v2.ts || true
fi

if [ "$RUN_WIPE_PROJ" = "true" ]; then
  echo "Apagando todos os projetos e tarefas (reconfiguracao)..."
  npx tsx prisma/wipe-projetos-tarefas.ts || true
fi

if [ "$RUN_WIPE_EQ" = "true" ]; then
  echo "Apagando todas as equipes e nucleos (clean slate)..."
  npx tsx prisma/wipe-equipes-nucleos.ts || true
fi

# Nucleos dos setores ADM (planilha LISTAGEM DE ATIVOS, 22/10/2026): roda uma unica vez (marca na auditoria), sem variavel de ambiente.
echo "Verificando nucleos ADM (uma vez)..."
npx tsx prisma/seed-nucleos-adm.ts || true

# Nucleos dos CONTRATOS (planilha LISTAGEM DE ATIVOS, 25/10/2026): roda uma unica vez (marca na auditoria), sem variavel de ambiente.
echo "Verificando nucleos de contratos (uma vez)..."
npx tsx prisma/seed-nucleos-contratos.ts || true

# Pessoas de cada nucleo (lotacao da planilha LISTAGEM DE ATIVOS, 25/10/2026): so' quem ainda nao tem nucleo; uma marca por pessoa, sem variavel de ambiente.
echo "Ligando as pessoas aos nucleos (uma vez por pessoa)..."
npx tsx prisma/seed-nucleos-pessoas.ts || true

# Acessos iniciais do novo controle de acesso (financeiro por pessoa; Denise; Allan e Vitor): uma vez por pessoa, sem variavel de ambiente.
echo "Aplicando acessos iniciais (uma vez por pessoa)..."
npx tsx prisma/seed-acessos-iniciais.ts || true
# Time da engenharia (Mariana, Juan, Luigi) dentro do nucleo ADM ENGENHARIA, pela lista de acessos acima: uma vez por pessoa (pedido de 10/12/2026).
echo "Colocando o time da engenharia no nucleo ADM ENGENHARIA (uma vez por pessoa)..."
npx tsx prisma/seed-nucleo-time.ts || true
echo "Liberando o acesso ao custo de pessoal (DP e direcao)..."
npx tsx prisma/seed-acesso-custo-pessoal.ts || true
echo "Liberando o acesso do Joao ao modulo PJs (cadastro do DP)..."
npx tsx prisma/seed-acesso-pjs.ts || true
echo "Conferindo o envio de e-mail das contestacoes de custo..."
npx tsx prisma/seed-contestacoes-email.ts || true

# (25/10/2026) O vinculo ao Senior por e-mail igual agora e' AUTOMATICO e dinamico (src/lib/acesso/vinculoSenior.ts), sem gravar nada: o vinculo
# gravado fica so' para o que o administrador escolhe. O seed antigo (prisma/seed-vinculos-senior-email.ts) nao roda mais no boot.

# Projeto de exemplo (ligado a um contrato) para o Bruno e o Breno: uma vez por pessoa, sem variavel de ambiente.
echo "Criando projetos de exemplo (uma vez por pessoa)..."
npx tsx prisma/seed-projetos-exemplo.ts || true

# Corrige a granularidade da RECEITA carregada em 27/11/2026 (estava 1 linha agregada por mes; devia ser item a item, igual a planilha): roda uma
# unica vez (marca na auditoria), antes do seed-p0.ts normal recarregar com os arquivos ja' atualizados.
echo "Corrigindo granularidade da RECEITA do P0 (uma vez)..."
npx tsx prisma/fix-p0-receita-item.ts || true

# P0 (linha de base de custos e receita) dos contratos, de prisma/data/p0/*.json: so' carrega a versao que ainda nao existe, ou o tipo que ainda
# nao tem; nunca sobrescreve nem apaga o que ja foi carregado.
echo "Carregando P0 dos contratos (so' o que ainda nao foi carregado)..."
npx tsx prisma/seed-p0.ts || true

# Nome de exibicao dos centros de custo 210 e 230 (so' troca o que ainda esta com o nome antigo do Senior; seguro repetir).
npx tsx prisma/seed-nomes-contratos.ts || true

echo "Iniciando aplicacao..."
exec npx next start -p 3000
