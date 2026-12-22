// Cota do assistente: perguntas por pessoa por dia e teto de perguntas por mes (somando todas as pessoas). PURO: a contagem entra por `DbCota`.
// Sem tabela nova: conta linhas da auditoria do app (AuditLog) com a acao "assistente.pergunta".
// Contar PERGUNTAS (e nao tokens) e' de proposito: com cache de prompt a entrada real fica em cache_read/cache_creation e uma soma de tokens
// subcontaria. O teto FIRME em dinheiro e' o limite de gasto do workspace no Console da Anthropic; o do app so' limita o volume.
// Fuso: Brasil sem horario de verao (UTC-3 fixo).

export type DbCota = {
  perguntasDesde(userId: string, desde: Date): Promise<number>;
  perguntasDoMesDesde(desde: Date): Promise<number>;
};

const BRT_MS = 3 * 60 * 60 * 1000;

export function inicioDoDia(agora: Date): Date {
  const local = new Date(agora.getTime() - BRT_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + BRT_MS);
}

export function inicioDoMes(agora: Date): Date {
  const local = new Date(agora.getTime() - BRT_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + BRT_MS);
}

export type ResultadoCota = { ok: true; restantesHoje: number } | { ok: false; motivo: "dia" | "mes"; mensagem: string };

export async function verificarCota(db: DbCota, userId: string, cfg: { limiteDia: number; tetoPerguntasMes: number }, agora: Date): Promise<ResultadoCota> {
  const hoje = await db.perguntasDesde(userId, inicioDoDia(agora));
  if (hoje >= cfg.limiteDia) return { ok: false, motivo: "dia", mensagem: `Você chegou ao limite de ${cfg.limiteDia} perguntas por dia. Volte amanhã.` };
  if (cfg.tetoPerguntasMes > 0) {
    const mes = await db.perguntasDoMesDesde(inicioDoMes(agora));
    if (mes >= cfg.tetoPerguntasMes) return { ok: false, motivo: "mes", mensagem: "O teto mensal de uso do assistente foi atingido. Ele volta no próximo mês, ou quando o time de Sistemas ampliar o teto." };
  }
  return { ok: true, restantesHoje: Math.max(0, cfg.limiteDia - hoje) };
}