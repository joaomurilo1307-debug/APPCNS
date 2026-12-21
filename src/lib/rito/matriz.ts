// Rito de Gestao: o faturamento e o resultado de cada contrato, agrupados por area com subtotais (a visao "pivot" do relatorio antigo: contratos nas linhas, meses nas colunas, total por
// setor e total geral) e as barras de resultado e margem por contrato num periodo. PURO: so' soma o que `contratosDoAno` ja calculou; nao recalcula nada, entao os totais batem com os cartoes.

import { margemDe } from "../resultado/calculo";
import { ROTULO_AREA_RITO, somar, type ContratoDoRito } from "./calculos";

export type IdDoGrupo = "AMBIENTAL" | "ENGENHARIA" | "SEM_AREA";
export const ROTULO_GRUPO: Record<IdDoGrupo, string> = { AMBIENTAL: ROTULO_AREA_RITO.AMBIENTAL, ENGENHARIA: ROTULO_AREA_RITO.ENGENHARIA, SEM_AREA: "Sem área definida" };
/** Ambiental primeiro, como no relatorio do Ritual; contrato sem area no cadastro vai por ultimo (soma na empresa, mas nao some). */
const ORDEM: ReadonlyArray<IdDoGrupo> = ["AMBIENTAL", "ENGENHARIA", "SEM_AREA"];

export const grupoDoContrato = (c: Pick<ContratoDoRito, "area">): IdDoGrupo => (c.area === "AMBIENTAL" ? "AMBIENTAL" : c.area === "ENGENHARIA" ? "ENGENHARIA" : "SEM_AREA");

export type GrupoDaMatriz = {
  id: IdDoGrupo;
  rotulo: string;
  contratos: ContratoDoRito[];
  /** Faturamento e resultado do grupo, mes a mes (12 posicoes). */
  faturamento: number[];
  resultado: number[];
  /** De janeiro ate o mes de referencia. */
  totalFaturamento: number;
  totalResultado: number;
  margem: number | null;
};
export type MatrizDeContratos = { grupos: GrupoDaMatriz[]; faturamento: number[]; resultado: number[]; totalFaturamento: number; totalResultado: number; margem: number | null };

const doze = (f: (i: number) => number): number[] => Array.from({ length: 12 }, (_, i) => f(i));
const limite = (mesRef: number): number => Math.min(Math.max(Number.isFinite(mesRef) ? Math.trunc(mesRef) : 0, 0), 11);

/**
 * Agrupa os contratos por area e soma mes a mes. Os totais (`total*`) vao de janeiro ate o mes de referencia, como o acumulado dos cartoes. Grupo sem contrato nao aparece.
 * `ordenarPor` decide a ordem dos contratos dentro do grupo: maior faturamento acumulado ou maior resultado acumulado primeiro (empate: pelo nome).
 */
export function agruparContratos(contratos: ReadonlyArray<ContratoDoRito>, mesRef: number, ordenarPor: "faturamento" | "resultado" = "resultado"): MatrizDeContratos {
  const ate = limite(mesRef);
  const soma = (cs: ReadonlyArray<ContratoDoRito>, campo: "base" | "resultado"): number[] => doze((i) => somar(cs.map((c) => c[campo][i] ?? 0)));
  const ate0 = (xs: number[]): number => somar(xs.slice(0, ate + 1));
  const chave = (c: ContratoDoRito): number => (ordenarPor === "faturamento" ? c.baseAcumulada : c.acumulado);
  const grupos: GrupoDaMatriz[] = [];
  for (const id of ORDEM) {
    const cs = contratos.filter((c) => grupoDoContrato(c) === id).sort((a, b) => chave(b) - chave(a) || a.nome.localeCompare(b.nome, "pt-BR"));
    if (cs.length === 0) continue;
    const faturamento = soma(cs, "base");
    const resultado = soma(cs, "resultado");
    const totalFaturamento = ate0(faturamento);
    const totalResultado = ate0(resultado);
    grupos.push({ id, rotulo: ROTULO_GRUPO[id], contratos: cs, faturamento, resultado, totalFaturamento, totalResultado, margem: margemDe(totalResultado, totalFaturamento) });
  }
  const faturamento = doze((i) => somar(grupos.map((g) => g.faturamento[i])));
  const resultado = doze((i) => somar(grupos.map((g) => g.resultado[i])));
  const totalFaturamento = ate0(faturamento);
  const totalResultado = ate0(resultado);
  return { grupos, faturamento, resultado, totalFaturamento, totalResultado, margem: margemDe(totalResultado, totalFaturamento) };
}

// ------------------------------------------------------------------------------------------------ barras de resultado e margem por contrato

export type PeriodoDasBarras = "mes" | "acumulado";
export type ItemDeBarra = { codccu: string; nome: string; cliente: string | null; resultado: number; faturamento: number; margem: number | null };
export type GrupoDeBarras = { id: IdDoGrupo; rotulo: string; itens: ItemDeBarra[]; resultado: number; faturamento: number; margem: number | null };
export type BarrasPorContrato = { grupos: GrupoDeBarras[]; resultado: number; faturamento: number; margem: number | null; maiorResultado: number; menorResultado: number };

/**
 * O resultado e a margem de cada contrato no mes de referencia ou no acumulado do ano, por area, do maior resultado para o menor. Contrato sem faturamento nem resultado no periodo nao entra.
 * A margem de um item e' o resultado dividido pelo faturamento DELE (null se nao houve faturamento); a do grupo e a do total usam as somas.
 */
export function barrasPorContrato(contratos: ReadonlyArray<ContratoDoRito>, mesRef: number, periodo: PeriodoDasBarras): BarrasPorContrato {
  const ate = limite(mesRef);
  const grupos: GrupoDeBarras[] = [];
  for (const id of ORDEM) {
    const itens: ItemDeBarra[] = contratos
      .filter((c) => grupoDoContrato(c) === id)
      .map((c) => {
        const resultado = periodo === "mes" ? c.resultado[ate] ?? 0 : c.acumulado;
        const faturamento = periodo === "mes" ? c.base[ate] ?? 0 : c.baseAcumulada;
        return { codccu: c.codccu, nome: c.nome, cliente: c.cliente, resultado, faturamento, margem: margemDe(resultado, faturamento) };
      })
      .filter((i) => Math.abs(i.resultado) >= 0.005 || Math.abs(i.faturamento) >= 0.005)
      .sort((a, b) => b.resultado - a.resultado || a.nome.localeCompare(b.nome, "pt-BR"));
    if (itens.length === 0) continue;
    const resultado = somar(itens.map((i) => i.resultado));
    const faturamento = somar(itens.map((i) => i.faturamento));
    grupos.push({ id, rotulo: ROTULO_GRUPO[id], itens, resultado, faturamento, margem: margemDe(resultado, faturamento) });
  }
  const todos = grupos.flatMap((g) => g.itens);
  const resultado = somar(grupos.map((g) => g.resultado));
  const faturamento = somar(grupos.map((g) => g.faturamento));
  return { grupos, resultado, faturamento, margem: margemDe(resultado, faturamento), maiorResultado: Math.max(0, ...todos.map((i) => i.resultado)), menorResultado: Math.min(0, ...todos.map((i) => i.resultado)) };
}
