// Comparativos do P0 que olham mais de um mes -- puro (sem React), testavel.
//   * compararHorizonte: o realizado do Senior contra o P0 em varios meses seguidos (ex.: set, out e nov), conta a conta. Usa o mesmo criterio de
//     compararMes em cada mes (inclusive a regra dos reembolsaveis, decidida mes a mes pelo dado) e junta as contas pela mesma chave.
//   * compararReceitaMensal: a receita realizada contra o P0 de receita, mes a mes, com o desvio de cada mes fechado.
// Nada e' estimado: so' reorganiza o que compararMes e o P0 ja' trazem.

import { soma, type ContaDoContrato, type Filtros } from "../custos/agregacao";
import { compararMes, statusDe, TOLERANCIA, type ModoReembolsavel, type StatusComparacao } from "./comparar";

type Filtro = Pick<Filtros, "tipo" | "grupo">;

const centavos = (v: number) => Math.round(v * 100) / 100;
/** delta / |previsto|; null quando nao ha previsto para comparar. */
const pctDe = (delta: number, previsto: number): number | null => (Math.abs(previsto) >= TOLERANCIA ? delta / Math.abs(previsto) : null);

/** Os `n` meses que terminam em `mes` (inclusive), do mais antigo ao mais novo: ("2026-11", 3) -> ["2026-09", "2026-10", "2026-11"]. */
export function mesesAteMes(mes: string, n: number): string[] {
  const [ano, m] = mes.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(ano, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

// ---------------------------------------------------------------- horizonte de varios meses (custo)

export type LinhaHorizonte = {
  chave: string;
  nome: string;
  grupoCodigo: string;
  grupoNome: string;
  reembolsavel: boolean;
  /** previsto e realizado de cada mes do horizonte, alinhados a `meses` */
  previstoMes: number[];
  realizadoMes: number[];
  previsto: number;
  realizado: number;
  /** realizado - previsto no horizonte inteiro: positivo = gastou mais do que o P0 previa */
  delta: number;
  pct: number | null;
  status: StatusComparacao;
  nota?: string;
};

export type GrupoHorizonte = {
  grupoCodigo: string;
  grupoNome: string;
  previstoMes: number[];
  realizadoMes: number[];
  previsto: number;
  realizado: number;
  delta: number;
  pct: number | null;
  linhas: LinhaHorizonte[];
};

export type ComparacaoDoHorizonte = {
  meses: string[];
  /** cada mes do horizonte esta dentro do periodo coberto pelo P0? */
  temP0: boolean[];
  /** como os reembolsaveis foram comparados em cada mes (conta unica ou contas R) */
  modosReembolsavel: ModoReembolsavel[];
  previstoMes: number[];
  realizadoMes: number[];
  previsto: number;
  realizado: number;
  delta: number;
  pct: number | null;
  grupos: GrupoHorizonte[];
  contagem: Record<StatusComparacao, number>;
};

const novoGrupo = (l: LinhaHorizonte, nMeses: number): GrupoHorizonte => ({
  grupoCodigo: l.grupoCodigo,
  grupoNome: l.grupoNome,
  previstoMes: Array.from({ length: nMeses }, () => 0),
  realizadoMes: Array.from({ length: nMeses }, () => 0),
  previsto: 0,
  realizado: 0,
  delta: 0,
  pct: null,
  linhas: [],
});

/**
 * Compara o P0 com o realizado em cada um dos `meses` e junta o resultado por conta: previsto e realizado de cada mes, e o total do horizonte.
 * Cada mes e' calculado por compararMes (mesma regra de reembolsaveis, filtros e busca); a conta que so' aparece em alguns meses fica com zero nos outros.
 * Os totais por mes batem sempre com os de compararMes.
 */
export function compararHorizonte(args: {
  p0: ReadonlyArray<ContaDoContrato>;
  realizado: ReadonlyArray<ContaDoContrato>;
  meses: ReadonlyArray<string>;
  periodo: { mesIni: string; mesFim: string };
  filtros: Filtro;
  busca?: string;
}): ComparacaoDoHorizonte {
  const { p0, realizado, meses, periodo, filtros, busca = "" } = args;
  const nMeses = meses.length;
  const porMes = meses.map((mes) => compararMes({ p0, realizado, mes, periodo, filtros, busca }));

  type Acumulo = { chave: string; nome: string; grupoCodigo: string; grupoNome: string; reembolsavel: boolean; previstoMes: number[]; realizadoMes: number[]; nota?: string };
  const itens = new Map<string, Acumulo>();
  porMes.forEach((c, i) => {
    for (const g of c.grupos) {
      for (const l of g.linhas) {
        const it: Acumulo = itens.get(l.chave) ?? {
          chave: l.chave,
          nome: l.nome,
          grupoCodigo: l.grupoCodigo,
          grupoNome: l.grupoNome,
          reembolsavel: l.reembolsavel,
          previstoMes: Array.from({ length: nMeses }, () => 0),
          realizadoMes: Array.from({ length: nMeses }, () => 0),
        };
        it.previstoMes[i] += l.previsto;
        it.realizadoMes[i] += l.realizado;
        if (!it.nota && l.nota) it.nota = l.nota;
        itens.set(l.chave, it);
      }
    }
  });

  const porTamanho = (a: LinhaHorizonte, b: LinhaHorizonte) => Math.max(b.previsto, b.realizado) - Math.max(a.previsto, a.realizado) || a.nome.localeCompare(b.nome, "pt-BR");
  const linhas: LinhaHorizonte[] = Array.from(itens.values()).map((it) => {
    const previstoMes = it.previstoMes.map(centavos);
    const realizadoMes = it.realizadoMes.map(centavos);
    const previsto = centavos(soma(previstoMes));
    const realizadoTotal = centavos(soma(realizadoMes));
    const delta = centavos(realizadoTotal - previsto);
    return { ...it, previstoMes, realizadoMes, previsto, realizado: realizadoTotal, delta, pct: pctDe(delta, previsto), status: statusDe(previsto, realizadoTotal) };
  });

  const porGrupo = new Map<string, GrupoHorizonte>();
  for (const l of linhas) {
    const g = porGrupo.get(l.grupoCodigo) ?? novoGrupo(l, nMeses);
    g.linhas.push(l);
    for (let i = 0; i < nMeses; i++) {
      g.previstoMes[i] += l.previstoMes[i];
      g.realizadoMes[i] += l.realizadoMes[i];
    }
    porGrupo.set(l.grupoCodigo, g);
  }
  const grupos: GrupoHorizonte[] = Array.from(porGrupo.values())
    .map((g) => {
      const previstoMes = g.previstoMes.map(centavos);
      const realizadoMes = g.realizadoMes.map(centavos);
      const previsto = centavos(soma(previstoMes));
      const realizadoTotal = centavos(soma(realizadoMes));
      const delta = centavos(realizadoTotal - previsto);
      return { ...g, previstoMes, realizadoMes, previsto, realizado: realizadoTotal, delta, pct: pctDe(delta, previsto), linhas: [...g.linhas].sort(porTamanho) };
    })
    .sort((a, b) => b.previsto + b.realizado - (a.previsto + a.realizado) || a.grupoNome.localeCompare(b.grupoNome, "pt-BR"));

  const previstoMes = porMes.map((c) => c.previsto);
  const realizadoMes = porMes.map((c) => c.realizado);
  const previsto = centavos(soma(previstoMes));
  const realizadoTotal = centavos(soma(realizadoMes));
  const delta = centavos(realizadoTotal - previsto);
  const contagem: Record<StatusComparacao, number> = { igual: 0, acima: 0, abaixo: 0, sem_previsao: 0, nao_realizado: 0 };
  for (const l of linhas) contagem[l.status]++;
  return {
    meses: [...meses],
    temP0: porMes.map((c) => c.temP0),
    modosReembolsavel: porMes.map((c) => c.modoReembolsavel),
    previstoMes,
    realizadoMes,
    previsto,
    realizado: realizadoTotal,
    delta,
    pct: pctDe(delta, previsto),
    grupos,
    contagem,
  };
}

// ---------------------------------------------------------------- receita realizada x P0, mes a mes

export type MesReceitaVsP0 = {
  mes: string;
  /** previsto no P0 de receita (null = mes fora do periodo do P0, sem previsao para comparar) */
  previsto: number | null;
  /** receita realizada (null = mes ainda por vir) */
  realizado: number | null;
  /** mes em andamento: o realizado ainda esta' crescendo, entao nao entra no desvio */
  parcial: boolean;
  /** realizado - previsto, so' em mes FECHADO com previsto e realizado; positivo = faturou mais do que o P0 previa */
  delta: number | null;
  /** delta / |previsto| (null sem previsto) */
  pct: number | null;
};

export type ReceitaVsP0 = {
  meses: MesReceitaVsP0[];
  /** soma do previsto dos meses mostrados */
  previsto: number;
  /** soma do realizado dos meses mostrados (inclui o mes em andamento) */
  realizado: number;
  /** so' os meses fechados que tem previsto e realizado: e' o desvio que vale; null enquanto nenhum mes fechou */
  fechados: { previsto: number; realizado: number; delta: number; pct: number | null; n: number; ate: string } | null;
};

/**
 * Receita realizada contra o P0 de receita, mes a mes. `previsto` e' o P0 somado por mes ("aaaa-mm" -> valor); com `periodo`, um mes dentro do
 * periodo sem linha no P0 (pausa) vale zero e um mes fora dele fica sem previsto; sem `periodo`, so' vale o mes que esta' no mapa.
 * `realizado` e' a receita bruta por mes; o mes sem registro vale zero ate o mes atual e fica vazio depois dele.
 */
export function compararReceitaMensal(args: {
  meses: ReadonlyArray<string>;
  previsto: ReadonlyMap<string, number> | null;
  periodo?: { mesIni: string; mesFim: string } | null;
  realizado: ReadonlyMap<string, number>;
  mesAtual: string;
}): ReceitaVsP0 {
  const { meses, previsto, periodo = null, realizado, mesAtual } = args;
  const linhas: MesReceitaVsP0[] = meses.map((mes) => {
    const dentro = periodo ? mes >= periodo.mesIni && mes <= periodo.mesFim : (previsto?.has(mes) ?? false);
    const p = previsto && dentro ? centavos(previsto.get(mes) ?? 0) : null;
    const r = mes <= mesAtual ? centavos(realizado.get(mes) ?? 0) : null;
    const delta = mes < mesAtual && p !== null && r !== null ? centavos(r - p) : null;
    return { mes, previsto: p, realizado: r, parcial: mes === mesAtual, delta, pct: delta !== null && p !== null ? pctDe(delta, p) : null };
  });
  const comDesvio = linhas.filter((l) => l.delta !== null);
  let fechados: ReceitaVsP0["fechados"] = null;
  if (comDesvio.length > 0) {
    const p = centavos(soma(comDesvio.map((l) => l.previsto ?? 0)));
    const r = centavos(soma(comDesvio.map((l) => l.realizado ?? 0)));
    const d = centavos(r - p);
    fechados = { previsto: p, realizado: r, delta: d, pct: pctDe(d, p), n: comDesvio.length, ate: comDesvio[comDesvio.length - 1].mes };
  }
  return {
    meses: linhas,
    previsto: centavos(soma(linhas.map((l) => l.previsto ?? 0))),
    realizado: centavos(soma(linhas.map((l) => l.realizado ?? 0))),
    fechados,
  };
}
