// Rito de Gestao: calculos (PUROS, sem banco). Os numeros vem dos MESMOS motores dos modulos que ja existem (Resultado Operacional e Custo por Centro de Custo, Receita e Medicao e Comercial),
// todos lidos do Senior. A tela monta o realizado em `LinhaDoResultado` (por `montarLinhas`); aqui so' se separa por area, se compara entre meses e se agrupa. Nada e' digitado.
//
//   Faturamento            receita liquida (ou bruta, conforme a opcao da tela) dos contratos
//   Resultado operacional  faturamento - custos - pessoal DOS CONTRATOS, sem o rateio dos nucleos ADM (o custo ADM aparece a parte)
//   Custo ADM              o que sobra nos centros administrativos: custos + pessoal (inclui o ADM de area e os impostos que ficam la)
//   Lucro                  resultado operacional - custo ADM = o resultado de TODOS os centros (igual ao do Resultado Operacional, ao centavo)
//
// Contrato que ainda nao tem area no cadastro nao some: entra em `semArea` e soma na empresa.

import { margemDe, mesDoCentro, resumir, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";
import { admDeArea, type Area as AreaDoCadastro } from "../areas";

export type AreaDoRito = "ENGENHARIA" | "AMBIENTAL";
export const ROTULO_AREA_RITO: Record<AreaDoRito, string> = { ENGENHARIA: "Engenharia", AMBIENTAL: "Ambiental" };

/** Primeiro ano da tela: a competencia e o custo de pessoal do Senior so' sao confiaveis de 2026 em diante. */
export const ANO_MINIMO = 2026;
export const ANO_MAXIMO = 2040;
export const anoValido = (ano: unknown): ano is number => typeof ano === "number" && Number.isInteger(ano) && ano >= ANO_MINIMO && ano <= ANO_MAXIMO;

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

/** Texto do periodo da tela: de janeiro ao mes de referencia ("janeiro a novembro de 2026"); com so' janeiro nao repete o mes ("janeiro de 2026"). `mesLongoDoRef` ja vem escrito ("novembro de 2026"). */
export function textoDoPeriodo(mesRef: number, mesLongoDoRef: string): string {
  return mesRef > 0 ? `janeiro a ${mesLongoDoRef}` : mesLongoDoRef;
}

/** Nome do mes na planilha: o mes em andamento leva asterisco (a tela marca "dez*"), porque os custos dele ainda nao estao completos. `mesCurtoDoMes` ja vem escrito ("dez/26"). */
export function rotuloDoMesNaPlanilha(mes: string, mesParcial: string, mesCurtoDoMes: string): string {
  return mesParcial !== "" && mes === mesParcial ? `${mesCurtoDoMes}*` : mesCurtoDoMes;
}

/** Mesmo mes do ano anterior ("2027-03" -> "2026-03"); null se o texto nao for aaaa-mm. */
export function mesDoAnoAnterior(chave: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(chave);
  return m ? `${Number(m[1]) - 1}-${m[2]}` : null;
}
/** Variacao sobre um valor de comparacao; null quando nao ha base (valor perto de zero). */
export const variacaoPct = (atual: number, anterior: number): number | null => (Math.abs(anterior) < 0.5 ? null : (atual - anterior) / Math.abs(anterior));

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

// ------------------------------------------------------------------------------------------------ um numero ao longo do ano

/** "maior" = quanto mais, melhor (faturamento, resultado, lucro); "menor" = quanto menos, melhor (custo ADM). */
export type Sentido = "maior" | "menor";

export type ResumoDoNumero = {
  /** Valor do mes de referencia. */
  mes: number;
  /** De janeiro ate o mes de referencia. */
  acumulado: number;
  /** Media mensal de janeiro ate o mes de referencia, so' dos meses que tem dado; null se nenhum. */
  media: number | null;
  /** O mes imediatamente anterior ao de referencia, quando tem dado; null no primeiro mes ou sem dado. */
  mesAnterior: number | null;
};

/** Mes de referencia (0 a 11, limitado) de uma serie de 12 meses: valor, acumulado do ano, media mensal e o mes anterior. */
export function resumirNumero(valores: ReadonlyArray<number>, temDado: ReadonlyArray<boolean>, mesRef: number): ResumoDoNumero {
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const comDado = valores.slice(0, ate + 1).filter((_, i) => temDado[i]);
  return {
    mes: valores[ate] ?? 0,
    acumulado: somar(valores.slice(0, ate + 1)),
    media: comDado.length ? arred(comDado.reduce((s, x) => s + x, 0) / comDado.length) : null,
    mesAnterior: ate > 0 && temDado[ate - 1] ? valores[ate - 1] ?? 0 : null,
  };
}

export type ResumoDaMargem = { mes: number | null; acumulada: number | null };

/** Margem operacional (resultado / faturamento) do mes de referencia e do acumulado ate ele; sem faturamento nao existe margem. */
export function resumirMargem(resultado: ReadonlyArray<number>, faturamento: ReadonlyArray<number>, mesRef: number): ResumoDaMargem {
  const ate = Math.min(Math.max(mesRef, 0), 11);
  return {
    mes: margemDe(resultado[ate] ?? 0, faturamento[ate] ?? 0),
    acumulada: margemDe(somar(resultado.slice(0, ate + 1)), somar(faturamento.slice(0, ate + 1))),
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
