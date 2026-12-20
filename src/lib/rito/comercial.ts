// Rito de Gestao, aba "Comercial": comparativo por ano (PURO), montado com as MESMAS regras do modulo Comercial (`indicadoresDoAno`: indicador FOR 7.0.28, meta de fechamento do proprio modulo).
// Nada e' digitado nem recalculado aqui: so' se junta o que o modulo ja calcula para cada ano.

import { anosDisponiveis, indicadoresDoAno } from "../comercial/indicadores";
import type { PropostaLeve } from "../comercial/tipos";

export type AnoComercial = {
  ano: number;
  propostas: number;
  /** Valor das propostas que entram no indicador (ganhas, nao ganhas, em andamento, canceladas e suspensas). */
  apresentado: number;
  ganho: number;
  /** Apresentado e nao ganho (apresentado - ganho). */
  naoGanho: number;
  ganhas: number;
  taxa: number | null;
  meta: number;
  metaAtingida: boolean | null;
  aditivos: { quantidade: number; valor: number };
};

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;

/** Os `maximo` anos mais recentes que tem proposta, do mais antigo para o mais novo. */
export function comparativoPorAno(propostas: PropostaLeve[], maximo = 6): AnoComercial[] {
  const anos = anosDisponiveis(propostas).slice(0, maximo).sort((a, b) => a - b);
  return anos.map((ano) => {
    const ind = indicadoresDoAno(propostas, ano);
    const aditivo = ind.porStatus.find((s) => s.status === "ADITIVO");
    return {
      ano,
      propostas: ind.total,
      apresentado: ind.apresentadas.valor,
      ganho: ind.fechadas.valor,
      naoGanho: arred(Math.max(0, ind.apresentadas.valor - ind.fechadas.valor)),
      ganhas: ind.fechadas.quantidade,
      taxa: ind.taxaValor,
      meta: ind.meta,
      metaAtingida: ind.metaAtingida,
      aditivos: { quantidade: aditivo?.quantidade ?? 0, valor: aditivo?.valor ?? 0 },
    };
  });
}
