// Rito de Gestao: o fechamento das divisoes (PURO). Timesheet, rateio ADM (de CLT e de PJ) e impostos so' mudam o custo de lugar: somando TODOS os centros da empresa, o que um centro cede
// outro recebe, e o total nao muda. Aqui cada divisao e' somada e posta lado a lado (recebido x cedido; lancado no Senior x depois de dividir) com a diferenca em centavos, para a tela provar
// que dividir nao criou nem fez sumir dinheiro. Tudo em centavos inteiros; so' vale com todos os centros da empresa (com o filtro de contratos a API traz so' parte deles).

import type { BaseMes } from "../custos/agregacao";
import type { LinhaDoResultado } from "../resultado/calculo";
import type { ImpostosApi } from "../resultado/montar";
import { TOLERANCIA } from "./conferencia";

export type LadoDoFechamento = { rotulo: string; valor: number };

export type ItemDeFechamento = {
  id: "timesheet" | "rateioAdm" | "timesheetPj" | "rateioAdmPj" | "impostos";
  /** Nome curto para a frase da faixa ("timesheet", "rateio ADM"...). */
  curto: string;
  rotulo: string;
  /** Por que as duas pontas tem que ser iguais. */
  porque: string;
  a: LadoDoFechamento;
  b: LadoDoFechamento;
  /** a - b, em reais com centavos. */
  diferenca: number;
  bate: boolean;
};

export type Fechamento = { itens: ItemDeFechamento[]; bate: boolean; divergentes: number };

const cent = (v: number | null | undefined): number => Math.round((v ?? 0) * 100);
const reais = (c: number): number => c / 100 || 0;

/** Soma de uma serie mensal nos meses do periodo, em centavos; mes que a API nao tem (indice negativo) conta zero. */
const somaNoPeriodo = (serie: ReadonlyArray<number> | null | undefined, idx: ReadonlyArray<number>): number => idx.reduce((s, i) => (i < 0 ? s : s + cent(serie?.[i])), 0);

/**
 * De uma divisao, o que cada centro ficou (em centavos, no periodo): os que receberam somam `recebido`, os que cederam somam `cedido` (em modulo). Divisao que so' muda o custo de lugar
 * tem recebido = cedido.
 */
export function recebidoECedido(centavosPorCentro: ReadonlyArray<number>): { recebido: number; cedido: number } {
  let recebido = 0;
  let cedido = 0;
  for (const c of centavosPorCentro) {
    if (c > 0) recebido += c;
    else cedido -= c;
  }
  return { recebido: reais(recebido), cedido: reais(cedido) };
}

function itemDe(base: Omit<ItemDeFechamento, "diferenca" | "bate">): ItemDeFechamento {
  const diferenca = reais(cent(base.a.valor) - cent(base.b.valor));
  return { ...base, diferenca, bate: Math.abs(diferenca) < TOLERANCIA };
}

export type EntradaDoFechamento = {
  /** TODAS as linhas da empresa (contratos e nucleos ADM, de qualquer area ou cliente), ja montadas com os criterios da tela. */
  todas: ReadonlyArray<LinhaDoResultado>;
  /** Meses do periodo (indices na ordem de `meses` da API): de janeiro ao mes de referencia. */
  idx: ReadonlyArray<number>;
  /** A tela mostra o pessoal (quem le tem o acesso): sem ele as linhas nao trazem timesheet nem rateio ADM. */
  comPessoal: boolean;
  /** Os centros como a API os entregou, com os impostos da empresa nas duas bases; null quando a conferencia dos impostos nao vale (sem a informacao ou custo reembolsavel). */
  impostos: { centros: ReadonlyArray<{ impostosEmpresa?: ImpostosApi | null }>; base: BaseMes } | null;
};

/** As divisoes da tela, cada uma com as duas pontas que tem que ser iguais. Divisao sem nenhum movimento no periodo nao aparece (nada a provar). */
export function fecharDivisoes(e: EntradaDoFechamento): Fechamento {
  const itens: ItemDeFechamento[] = [];
  const pessoas = e.comPessoal ? e.todas.filter((l) => !!l.pessoal) : [];
  const divisao = (id: ItemDeFechamento["id"], curto: string, rotulo: string, porque: string, liquidos: ReadonlyArray<number>) => {
    const { recebido, cedido } = recebidoECedido(liquidos);
    if (recebido === 0 && cedido === 0) return;
    itens.push(itemDe({ id, curto, rotulo, porque, a: { rotulo: "Recebido pelos centros", valor: recebido }, b: { rotulo: "Cedido pelos centros", valor: cedido } }));
  };
  if (pessoas.length > 0) {
    divisao("timesheet", "timesheet", "Timesheet", "As horas aprovadas só mudam o custo de lugar: o que um contrato cede, outro recebe; somando todos os centros da empresa o pessoal não muda.", pessoas.map((l) => somaNoPeriodo(l.timesheet, e.idx)));
    divisao("rateioAdm", "rateio ADM", "Rateio ADM", "O custo dos núcleos ADM passa para os contratos: o que os núcleos cedem, os contratos recebem; o pessoal da empresa não muda.", pessoas.map((l) => somaNoPeriodo(l.rateioAdm, e.idx)));
    if (pessoas.some((l) => !!l.pj)) {
      divisao("timesheetPj", "timesheet do PJ", "Timesheet, parte PJ", "A parte do timesheet que é PJ também só muda de lugar.", pessoas.map((l) => somaNoPeriodo(l.pj?.timesheet, e.idx)));
      divisao("rateioAdmPj", "rateio ADM do PJ", "Rateio ADM, parte PJ", "A parte do rateio ADM que é PJ também só muda de lugar.", pessoas.map((l) => somaNoPeriodo(l.pj?.rateioAdm, e.idx)));
    }
  }
  if (e.impostos) {
    let lancado = 0;
    let rateado = 0;
    for (const c of e.impostos.centros) {
      const x = c.impostosEmpresa?.[e.impostos.base];
      if (!x) continue;
      for (const i of e.idx) {
        if (i < 0) continue;
        lancado += cent(x.lancado[i]);
        rateado += cent(x.rateado[i]);
      }
    }
    if (lancado !== 0 || rateado !== 0) {
      itens.push(itemDe({ id: "impostos", curto: "impostos", rotulo: "Impostos (todos)", porque: "O PIS e a COFINS são divididos entre os contratos (impostos dos contratos) e os demais impostos ficam no ADM Financeiro (impostos da empresa); só mudam de lugar: a soma de todos os centros é a que o Senior lançou.", a: { rotulo: "Lançado no Senior", valor: reais(lancado) }, b: { rotulo: "Contratos + ADM", valor: reais(rateado) } }));
    }
  }
  const divergentes = itens.filter((i) => !i.bate).length;
  return { itens, bate: divergentes === 0, divergentes };
}
