// Rito de Gestao, aba "Carteira": calculos PUROS sobre o que a tela Receita e Medicao ja devolve (/api/medicao: contratos de venda e pedidos do Senior). Nada e' digitado nem estimado
// alem de uma conta simples de cobertura (saldo / media mensal recente), que a tela explica.

import { mesesDoAno, somar } from "./calculos";

export type ContratoMedicao = {
  numCtr: string;
  numOfi: string;
  codccu: string | null;
  ccuNome: string | null;
  maisDeUmCcu: boolean;
  /** Inicio do contrato no Senior (aaaa-mm-dd); ausente em respostas antigas. */
  inicio?: string | null;
  valorContratado: number;
  valorMedido: number;
  /** Contratado - medido (negativo = medido acima do contratado). */
  saldo: number;
  /** Medido / contratado (passa de 1 quando o contrato foi medido acima do contratado). */
  pct: number;
  /** Medido de cada mes do periodo pedido (aaaa-mm). */
  serie: { mes: string; valor: number }[];
};

export type DadosMedicao = { mesAtual: string; contratos: ContratoMedicao[] };

/** Medido de cada um dos 12 meses do ano, somando todos os contratos (em centavos inteiros: a soma nao acumula erro de ponto flutuante). */
export function medidoPorMes(contratos: ReadonlyArray<{ serie: ReadonlyArray<{ mes: string; valor: number }> }>, ano: number): number[] {
  const indice = new Map(mesesDoAno(ano).map((m, i) => [m, i] as const));
  const centavos = Array.from({ length: 12 }, () => 0);
  for (const c of contratos) {
    for (const p of c.serie) {
      const i = indice.get(p.mes);
      if (i !== undefined) centavos[i] += Math.round(p.valor * 100);
    }
  }
  return centavos.map((v) => v / 100);
}

export type ResumoCarteira = { contratado: number; medido: number; saldo: number; pctMedido: number | null; contratos: number; acimaDoContratado: number };

/** Contratado, medido e saldo do conjunto. Contrato medido acima do contratado reduz o saldo do conjunto e e' contado a parte, para a tela avisar. */
export function resumirCarteira(contratos: ReadonlyArray<{ valorContratado: number; valorMedido: number }>): ResumoCarteira {
  const contratado = somar(contratos.map((c) => c.valorContratado));
  const medido = somar(contratos.map((c) => c.valorMedido));
  return {
    contratado,
    medido,
    saldo: somar([contratado, -medido]),
    pctMedido: contratado > 0 ? medido / contratado : null,
    contratos: contratos.length,
    acimaDoContratado: contratos.filter((c) => c.valorMedido > c.valorContratado + 0.005).length,
  };
}

/** Media mensal dos ultimos `n` meses COM dado, contando de tras para a frente a partir do mes de referencia (0 a 11). Null se nao houver nenhum. */
export function mediaUltimosMeses(valores: ReadonlyArray<number>, temDado: ReadonlyArray<boolean>, mesRef: number, n = 3): number | null {
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const janela: number[] = [];
  for (let i = ate; i >= 0 && janela.length < n; i--) if (temDado[i]) janela.push(valores[i] ?? 0);
  return janela.length ? Math.round((janela.reduce((s, x) => s + x, 0) / janela.length) * 100) / 100 : null;
}

/** Quantos meses de medicao o saldo cobre, no ritmo da media mensal recente. Null sem saldo a medir ou sem medicao recente. */
export const coberturaEmMeses = (saldo: number, mediaMensal: number | null): number | null => (saldo > 0 && mediaMensal !== null && mediaMensal > 0 ? saldo / mediaMensal : null);
