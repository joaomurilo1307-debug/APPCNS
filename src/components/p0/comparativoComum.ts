// Pecas de apresentacao que os comparativos do P0 compartilham (mes unico, varios meses e receita): selos de situacao, cores e textos de desvio.

import { moeda, percentual } from "@/lib/custos/formato";
import type { StatusComparacao } from "@/lib/p0/comparar";

export const SELO: Record<StatusComparacao, { t: string; c: string }> = {
  acima: { t: "Acima do P0", c: "bg-red-100 text-red-700" },
  abaixo: { t: "Abaixo do P0", c: "bg-emerald-100 text-emerald-800" },
  igual: { t: "Igual ao P0", c: "bg-gray-100 text-gray-600" },
  sem_previsao: { t: "Sem previsão", c: "bg-violet-100 text-violet-800" },
  nao_realizado: { t: "Não realizado", c: "bg-slate-200 text-slate-700" },
};

/** "(+12,3%)" / "(−4%)" entre parenteses, ao lado do valor; vazio sem previsto para comparar. */
export const pctTexto = (p: number | null) => (p === null ? "" : `(${p > 0 ? "+" : "−"}${percentual(Math.abs(p), Math.abs(p) < 0.1 ? 1 : 0)})`);

/** "+12,3%" / "−4%" / "0%" / "—": o desvio em % do previsto, sozinho (para colunas); "—" sem previsto para comparar. */
export function pctSinal(p: number | null): string {
  if (p === null) return "—";
  if (Math.abs(p) < 0.0005) return "0%";
  return `${p > 0 ? "+" : "−"}${percentual(Math.abs(p), Math.abs(p) < 0.1 ? 1 : 0)}`;
}

/** Custo: vermelho = gastou mais do que o P0 previa, verde = gastou menos. */
export const corDelta = (d: number) => (d > 0.005 ? "text-red-600" : d < -0.005 ? "text-emerald-700" : "text-gray-500");

/** Receita: o sinal inverte. Verde = faturou mais do que o P0 previa, vermelho = faturou menos. */
export const corDeltaReceita = (d: number) => (d > 0.005 ? "text-emerald-700" : d < -0.005 ? "text-red-600" : "text-gray-500");

export const dinheiroComSinal = (d: number) => `${d > 0.005 ? "+" : d < -0.005 ? "−" : ""}${moeda(Math.abs(d))}`;
