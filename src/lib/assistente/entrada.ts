// Entrada da conversa (fase 1): normaliza o historico que a tela envia. PURO: testavel sem rede nem banco.
// Regras:
//  - so' "user" e "assistant", sempre texto; qualquer outro formato = entrada invalida (400);
//  - mensagens vazias (ex.: resposta que saiu em branco) sao descartadas, e duas do mesmo papel em seguida viram uma;
//  - respostas antigas (e perguntas antigas) maiores que o limite sao cortadas: o historico nunca derruba a conversa;
//  - o limite de 4.000 caracteres vale SO' para a pergunta nova (a ultima), que precisa ser do usuario e nao vazia;
//  - ficam so' as ultimas mensagens (a conversa comeca e termina em "user").

export const LIMITE_PERGUNTA = 4000;
export const LIMITE_MENSAGEM_ANTIGA = 4000;
export const MAX_MENSAGENS_RECEBIDAS = 200;
export const MAX_MENSAGENS_ENVIADAS = 20;

export type Mensagem = { role: "user" | "assistant"; content: string };
export type EntradaNormalizada = { ok: true; mensagens: Mensagem[] } | { ok: false; erro: string };

const INVALIDA = { ok: false, erro: "Pergunta inválida." } as const;

export function normalizarMensagens(bruto: unknown): EntradaNormalizada {
  const lista = (bruto as { mensagens?: unknown } | null)?.mensagens;
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAX_MENSAGENS_RECEBIDAS) return INVALIDA;

  const limpas: Mensagem[] = [];
  for (const m of lista) {
    const role = (m as any)?.role;
    const content = (m as any)?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return INVALIDA;
    const texto = content.trim();
    if (texto) limpas.push({ role, content: texto });
  }

  // a ultima mensagem RECEBIDA tem de ser a pergunta nova: do usuario, nao vazia e dentro do limite
  const ultimaRecebida = lista[lista.length - 1] as { role: string; content: string };
  const pergunta = ultimaRecebida.content.trim();
  if (ultimaRecebida.role !== "user" || !pergunta || pergunta.length > LIMITE_PERGUNTA) {
    return { ok: false, erro: pergunta.length > LIMITE_PERGUNTA ? `A pergunta passa de ${LIMITE_PERGUNTA} caracteres.` : "Pergunta inválida." };
  }

  const fundidas: Mensagem[] = [];
  for (let i = 0; i < limpas.length; i++) {
    const eUltima = i === limpas.length - 1;
    const texto = eUltima ? limpas[i].content : limpas[i].content.slice(0, LIMITE_MENSAGEM_ANTIGA);
    const anterior = fundidas[fundidas.length - 1];
    if (anterior && anterior.role === limpas[i].role) anterior.content += "\n\n" + texto;
    else fundidas.push({ role: limpas[i].role, content: texto });
  }

  let final = fundidas.slice(-MAX_MENSAGENS_ENVIADAS);
  while (final.length > 0 && final[0].role !== "user") final = final.slice(1);
  if (final.length === 0 || final[final.length - 1].role !== "user") return INVALIDA;
  return { ok: true, mensagens: final };
}
