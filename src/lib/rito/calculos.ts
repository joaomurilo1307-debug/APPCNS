// Rito de Gestao: calculos (PUROS, sem banco). Os numeros do realizado vem do MESMO motor do Resultado Operacional (`LinhaDoResultado`, montada por `montarLinhas`); aqui so' se
// separam por area, comparam com as metas e agrupam. Nada e' digitado alem das metas (metas.ts).
//
//   Faturamento            receita liquida (ou bruta, conforme a opcao da tela) dos contratos
//   Resultado operacional  faturamento - custos - pessoal DOS CONTRATOS, sem o rateio dos nucleos ADM (o custo ADM aparece a parte)
//   Custo ADM              o que sobra nos centros administrativos: custos + pessoal (inclui o ADM de area e os impostos que ficam la)
//   Lucro                  resultado operacional - custo ADM = o resultado de TODOS os centros (igual ao do Resultado Operacional, ao centavo)
//
// Meta: resultado operacional da meta = faturamento da meta x margem da meta (por area); lucro da meta = resultado operacional da meta - custo ADM da meta.
// Contrato que ainda nao tem area no cadastro nao some: entra em `semArea` e soma na empresa.

import { AREAS_DO_RITO, type AreaDoRito, type MetasDoAno } from "./metas";
import { margemDe, mesDoCentro, resumir, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";
import { admDeArea, type Area as AreaDoCadastro } from "../areas";

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;
export const somar = (xs: ReadonlyArray<number>): number => arred(xs.reduce((s, x) => s + x, 0));
export const acumular = (xs: ReadonlyArray<number>): number[] => {
  let a = 0;
  return xs.map((x) => (a = arred(a + x)));
};
function doze<T>(f: (i: number) => T): T[] {
  return Array.from({ length: 12 }, (_, i) => f(i));
}

export const chaveDoMes = (ano: number, i: number): string => `${ano}-${String(i + 1).padStart(2, "0")}`;
export const mesesDoAno = (ano: number): string[] => doze((i) => chaveDoMes(ano, i));
/** Mesmo mes do ano anterior ("2027-03" -> "2026-03"); null se o texto nao for aaaa-mm. */
export function mesDoAnoAnterior(chave: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(chave);
  return m ? `${Number(m[1]) - 1}-${m[2]}` : null;
}
/** Variacao sobre o ano anterior; null quando nao ha base de comparacao (anterior perto de zero). */
export const variacaoPct = (atual: number, anterior: number): number | null => (Math.abs(anterior) < 0.5 ? null : (atual - anterior) / Math.abs(anterior));

// ------------------------------------------------------------------------------------------------ metas derivadas

export type MetasDerivadas = {
  areas: Record<AreaDoRito, { faturamento: number[]; margem: number[]; resultado: number[] }>;
  empresa: { faturamento: number[]; resultado: number[]; custoAdm: number[]; lucro: number[] };
};

export function derivarMetas(m: MetasDoAno): MetasDerivadas {
  const porArea = (a: AreaDoRito) => {
    const fat = m.areas[a].faturamento.map(arred);
    const mar = m.areas[a].margem.slice();
    return { faturamento: fat, margem: mar, resultado: fat.map((f, i) => arred(f * (mar[i] ?? 0))) };
  };
  const areas = { ENGENHARIA: porArea("ENGENHARIA"), AMBIENTAL: porArea("AMBIENTAL") };
  const soma = (campo: "faturamento" | "resultado") => doze((i) => arred(AREAS_DO_RITO.reduce((s, a) => s + (areas[a][campo][i] ?? 0), 0)));
  const faturamento = soma("faturamento");
  const resultado = soma("resultado");
  const custoAdm = m.custoAdm.map(arred);
  return { areas, empresa: { faturamento, resultado, custoAdm, lucro: resultado.map((r, i) => arred(r - (custoAdm[i] ?? 0))) } };
}

// ------------------------------------------------------------------------------------------------ realizado do ano

export type SerieRealizada = { faturamento: number[]; resultado: number[] };
export type RealizadoDoAno = {
  ano: number;
  /** Os 12 meses do ano: o mes existe na base do Resultado (fechado ou em andamento). Sem dado, o realizado e' zero e a tela mostra "–". */
  temDado: boolean[];
  areas: Record<AreaDoRito, SerieRealizada>;
  semArea: SerieRealizada;
  empresa: SerieRealizada & { custoAdm: number[]; lucro: number[] };
};

export function realizadoDoAno(linhas: ReadonlyArray<LinhaDoResultado>, meses: ReadonlyArray<string>, ano: number, o: Opcoes): RealizadoDoAno {
  const contratos = linhas.filter((l) => l.tipo === "CONTRATO");
  const adm = linhas.filter((l) => l.tipo === "ADMINISTRATIVO");
  const porArea: Record<AreaDoRito, LinhaDoResultado[]> = {
    ENGENHARIA: contratos.filter((l) => l.area === "ENGENHARIA"),
    AMBIENTAL: contratos.filter((l) => l.area === "AMBIENTAL"),
  };
  const sem = contratos.filter((l) => l.area !== "ENGENHARIA" && l.area !== "AMBIENTAL");
  const indice = mesesDoAno(ano).map((m) => meses.indexOf(m));
  const serie = (ls: ReadonlyArray<LinhaDoResultado>): SerieRealizada => {
    const r = indice.map((idx) => (idx < 0 ? null : resumir(ls, [idx], o)));
    return { faturamento: r.map((x) => (x ? x.base : 0)), resultado: r.map((x) => (x ? x.resultado : 0)) };
  };
  const areas = { ENGENHARIA: serie(porArea.ENGENHARIA), AMBIENTAL: serie(porArea.AMBIENTAL) };
  const semArea = serie(sem);
  const partes = [areas.ENGENHARIA, areas.AMBIENTAL, semArea];
  const faturamento = doze((i) => arred(partes.reduce((s, p) => s + p.faturamento[i], 0)));
  const resultado = doze((i) => arred(partes.reduce((s, p) => s + p.resultado[i], 0)));
  const custoAdm = indice.map((idx) => (idx < 0 ? 0 : arred(-resumir(adm, [idx], o).resultado)));
  return { ano, temDado: indice.map((idx) => idx >= 0), areas, semArea, empresa: { faturamento, resultado, custoAdm, lucro: resultado.map((r, i) => arred(r - custoAdm[i])) } };
}

/** Indice (0 a 11) do ultimo mes do ano que tem dado; -1 se nenhum. */
export const ultimoMesComDado = (temDado: ReadonlyArray<boolean>): number => temDado.lastIndexOf(true);

// ------------------------------------------------------------------------------------------------ realizado x meta

/** "maior" = quanto mais, melhor (faturamento, resultado, lucro); "menor" = quanto menos, melhor (custo ADM). */
export type Sentido = "maior" | "menor";
export type Situacao = "atingida" | "abaixo" | "sem-meta";

/** Realizado / meta; null quando nao ha meta (zero ou negativa: nao existe percentual de atingimento). */
export const atingimentoDe = (realizado: number, meta: number): number | null => (meta > 0 ? realizado / meta : null);

export function situacaoDe(realizado: number, meta: number, sentido: Sentido): Situacao {
  if (Math.abs(meta) < 0.005) return "sem-meta";
  return (sentido === "maior" ? realizado >= meta - 0.005 : realizado <= meta + 0.005) ? "atingida" : "abaixo";
}

export type ParteDaMeta = { realizado: number; meta: number; atingimento: number | null; saldo: number; situacao: Situacao };
export type ResumoDaMeta = {
  mes: ParteDaMeta;
  acumulado: ParteDaMeta;
  /** `falta` = o que ainda precisa realizar para fechar a meta do ano (maior) ou o que ainda cabe no teto do ano (menor; negativo = estourou). */
  ano: { meta: number; falta: number };
};

/** Mes de referencia (0 a 11) e acumulado do ano ate ele, contra a meta. `saldo` positivo = a favor da meta, nos dois sentidos. */
export function resumirMeta(realizado: ReadonlyArray<number>, meta: ReadonlyArray<number>, mesRef: number, sentido: Sentido): ResumoDaMeta {
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const parte = (re: number, me: number): ParteDaMeta => ({ realizado: re, meta: me, atingimento: atingimentoDe(re, me), saldo: arred(sentido === "maior" ? re - me : me - re), situacao: situacaoDe(re, me, sentido) });
  const acumRe = somar(realizado.slice(0, ate + 1));
  const metaAno = somar(meta);
  return {
    mes: parte(realizado[ate] ?? 0, meta[ate] ?? 0),
    acumulado: parte(acumRe, somar(meta.slice(0, ate + 1))),
    ano: { meta: metaAno, falta: sentido === "maior" ? arred(Math.max(0, metaAno - acumRe)) : arred(metaAno - acumRe) },
  };
}

export type ParteDaMargem = { realizado: number | null; meta: number | null; diferenca: number | null; situacao: Situacao };
export type ResumoDaMargem = { mes: ParteDaMargem; acumulado: ParteDaMargem };

function parteDaMargem(resultado: number, faturamento: number, resultadoMeta: number, faturamentoMeta: number): ParteDaMargem {
  const realizado = margemDe(resultado, faturamento);
  const meta = margemDe(resultadoMeta, faturamentoMeta);
  const diferenca = realizado !== null && meta !== null ? realizado - meta : null;
  const situacao: Situacao = realizado === null || meta === null || Math.abs(meta) < 1e-9 ? "sem-meta" : realizado >= meta - 1e-9 ? "atingida" : "abaixo";
  return { realizado, meta, diferenca, situacao };
}

/** Margem operacional (resultado / faturamento) do mes de referencia e do acumulado, contra a margem da meta. */
export function resumirMargem(resultado: ReadonlyArray<number>, faturamento: ReadonlyArray<number>, resultadoMeta: ReadonlyArray<number>, faturamentoMeta: ReadonlyArray<number>, mesRef: number): ResumoDaMargem {
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const ac = (xs: ReadonlyArray<number>) => somar(xs.slice(0, ate + 1));
  return {
    mes: parteDaMargem(resultado[ate] ?? 0, faturamento[ate] ?? 0, resultadoMeta[ate] ?? 0, faturamentoMeta[ate] ?? 0),
    acumulado: parteDaMargem(ac(resultado), ac(faturamento), ac(resultadoMeta), ac(faturamentoMeta)),
  };
}

// ------------------------------------------------------------------------------------------------ por contrato

export type ContratoDoRito = {
  codccu: string;
  nome: string;
  cliente: string | null;
  area: LinhaDoResultado["area"];
  resultado: number[];
  /** Receita considerada (liquida ou bruta) de cada mes: a base da margem. */
  base: number[];
  acumulado: number;
  baseAcumulada: number;
  margem: number | null;
};

/** Contratos do ano, mes a mes (12 posicoes); o acumulado vai ate o mes de referencia. Contrato sem nenhum movimento no ano nao aparece. */
export function contratosDoAno(linhas: ReadonlyArray<LinhaDoResultado>, meses: ReadonlyArray<string>, ano: number, mesRef: number, o: Opcoes, area: AreaDoRito | "todas"): ContratoDoRito[] {
  const indice = mesesDoAno(ano).map((m) => meses.indexOf(m));
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const saida: ContratoDoRito[] = [];
  for (const l of linhas) {
    if (l.tipo !== "CONTRATO" || (area !== "todas" && l.area !== area)) continue;
    const ms = indice.map((idx) => (idx < 0 ? null : mesDoCentro(l, idx, o)));
    const resultado = ms.map((m) => (m ? m.resultado : 0));
    const base = ms.map((m) => (m ? (o.liquida ? m.receitaLiquida : m.receita) : 0));
    if (!resultado.some((v) => v !== 0) && !base.some((v) => v !== 0)) continue;
    const acumulado = somar(resultado.slice(0, ate + 1));
    const baseAcumulada = somar(base.slice(0, ate + 1));
    saida.push({ codccu: l.codccu, nome: l.nome, cliente: l.cliente, area: l.area, resultado, base, acumulado, baseAcumulada, margem: margemDe(acumulado, baseAcumulada) });
  }
  return saida;
}

export type ItemPareto = { chave: string; valor: number; participacao: number; acumulada: number; faixa: "A" | "B" | "C" };

/**
 * Curva ABC (Pareto): ordena do maior para o menor e acumula a participacao no total dos valores POSITIVOS. Faixa A = ate 80% do total (o item que cruza os 80% ainda e' A),
 * B = ate 95%, C = o resto (inclui quem tem valor zero ou negativo). Convencao classica da curva ABC.
 */
export function pareto(itens: ReadonlyArray<{ chave: string; valor: number }>): ItemPareto[] {
  const ordenados = [...itens].sort((a, b) => b.valor - a.valor);
  const total = ordenados.reduce((s, i) => s + (i.valor > 0 ? i.valor : 0), 0);
  let acum = 0;
  return ordenados.map((i) => {
    const anterior = total > 0 ? acum / total : 1;
    const parte = total > 0 && i.valor > 0 ? i.valor / total : 0;
    acum += i.valor > 0 ? i.valor : 0;
    return { chave: i.chave, valor: i.valor, participacao: parte, acumulada: total > 0 ? Math.min(1, acum / total) : 1, faixa: anterior < 0.8 ? "A" : anterior < 0.95 ? "B" : "C" };
  });
}

// ------------------------------------------------------------------------------------------------ custo ADM por nucleo

export type NucleoAdm = {
  codccu: string;
  nome: string;
  /** Area a que o ADM pertence quando e' um ADM de area (Engenharia ou Ambiental); null = estrutura da empresa. */
  deArea: AreaDoCadastro | null;
  custo: number[];
  pessoal: number[];
  total: number[];
  acumulado: number;
  ultimoMes: number;
  /** Media dos meses ANTES do mes de referencia (so' os que tem dado); null no primeiro mes. */
  mediaAnteriores: number | null;
  participacao: number | null;
};

export function composicaoAdm(linhas: ReadonlyArray<LinhaDoResultado>, meses: ReadonlyArray<string>, ano: number, mesRef: number, o: Opcoes): NucleoAdm[] {
  const indice = mesesDoAno(ano).map((m) => meses.indexOf(m));
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const lista: NucleoAdm[] = [];
  for (const l of linhas) {
    if (l.tipo !== "ADMINISTRATIVO") continue;
    const ms = indice.map((idx) => (idx < 0 ? null : mesDoCentro(l, idx, o)));
    const custo = ms.map((m) => (m ? m.custo : 0));
    const pessoal = ms.map((m) => (m ? m.pessoal : 0));
    const total = custo.map((c, i) => arred(c + pessoal[i]));
    if (!total.some((v) => v !== 0)) continue;
    const anteriores = total.slice(0, ate).filter((_, i) => indice[i] >= 0);
    lista.push({
      codccu: l.codccu, nome: l.nome, deArea: admDeArea(l.codccu), custo, pessoal, total,
      acumulado: somar(total.slice(0, ate + 1)), ultimoMes: total[ate] ?? 0,
      mediaAnteriores: anteriores.length ? arred(anteriores.reduce((s, x) => s + x, 0) / anteriores.length) : null, participacao: null,
    });
  }
  const soma = somar(lista.map((n) => n.acumulado));
  return lista.map((n) => ({ ...n, participacao: Math.abs(soma) < 0.005 ? null : n.acumulado / soma })).sort((a, b) => b.acumulado - a.acumulado);
}
