// Assistente CNS1 dentro do app (fase 1): configuracao lida de variaveis de ambiente. PURO (sem banco, sem rede): testavel.
// Nada de chave nem modelo no codigo (o repositorio e' publico): a chave e o modelo vem do servidor.
//   ANTHROPIC_API_KEY            chave da empresa (colada por quem administra o servidor, no painel do Hostinger; nunca no codigo)
//   ASSISTENTE_MODELO            id do modelo (decidido apos o teste de 20 perguntas)
//   ASSISTENTE_LIGADO            "1" liga o assistente (interruptor separado, desligado por padrao)
//   ASSISTENTE_ESFORCO           opcional: low | medium | high (sem valor, a API usa o padrao do modelo)
//   ASSISTENTE_MAX_TOKENS        opcional: teto de saida por volta (padrao 8000)
//   ASSISTENTE_MAX_VOLTAS        opcional: voltas de ferramenta por pergunta (padrao 8)
//   ASSISTENTE_LIMITE_DIA        opcional: perguntas por pessoa por dia (padrao 30)
//   ASSISTENTE_TETO_PERGUNTAS_MES opcional: perguntas por mes, somando todas as pessoas (padrao 1500; 0 = sem teto no app). O teto FIRME em dinheiro e' o limite de gasto do workspace no Console da Anthropic.
//   ASSISTENTE_URL_INTERNA       opcional: onde o servidor chama o proprio app (padrao http://127.0.0.1:3000)

export type ConfigAssistente = {
  chave: string | null;
  modelo: string | null;
  ligado: boolean;
  esforco: "low" | "medium" | "high" | null;
  maxTokens: number;
  maxVoltas: number;
  limiteDia: number;
  tetoPerguntasMes: number;
  urlInterna: string;
};

function inteiro(v: string | undefined, padrao: number, min: number, max: number): number {
  if (v === undefined || v.trim() === "") return padrao;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : padrao;
}

export function lerConfig(env: Record<string, string | undefined>): ConfigAssistente {
  const esforco = (env.ASSISTENTE_ESFORCO ?? "").trim();
  return {
    chave: env.ANTHROPIC_API_KEY?.trim() || null,
    modelo: env.ASSISTENTE_MODELO?.trim() || null,
    ligado: env.ASSISTENTE_LIGADO === "1",
    esforco: esforco === "low" || esforco === "medium" || esforco === "high" ? esforco : null,
    maxTokens: inteiro(env.ASSISTENTE_MAX_TOKENS, 8000, 1000, 32000),
    maxVoltas: inteiro(env.ASSISTENTE_MAX_VOLTAS, 8, 1, 15),
    limiteDia: inteiro(env.ASSISTENTE_LIMITE_DIA, 30, 1, 1000),
    tetoPerguntasMes: inteiro(env.ASSISTENTE_TETO_PERGUNTAS_MES, 1500, 0, 1_000_000),
    urlInterna: (env.ASSISTENTE_URL_INTERNA?.trim() || "http://127.0.0.1:3000").replace(/\/+$/, ""),
  };
}

/** Sem chave, sem modelo ou desligado: a tela diz "assistente nao configurado". */
export function configurado(c: ConfigAssistente): boolean {
  return c.ligado && !!c.chave && !!c.modelo;
}
