// Timesheet: a lista "pessoa a pessoa" do mes (o que a rota /api/custo-pessoal/rateio-timesheet/pessoas devolve) virada do avesso, contrato a contrato (PURO). Cada contrato com as pessoas
// que tiveram custo dividido para ele, o valor e a parte das horas. Soma em centavos inteiros: o total dos contratos e' igual ao total dividido entre as pessoas, ao centavo.
// Quando a rota traz as horas (minutos), cada pessoa no contrato traz tambem as horas e a parcela das horas dela, e o contrato soma as horas (cada pessoa conta uma vez).

import { chavePessoa } from "../pjs/mesclar";

export type PessoaDoRateio = {
  tipo: "CLT" | "PJ";
  nome: string;
  /** Custo da pessoa no mes (antes de dividir). */
  total: number;
  /** Horas aprovadas da pessoa no mes, em minutos (ausente ou null quando a rota nao traz as horas). */
  minutos?: number | null;
  /** Horas sem centro de custo, em minutos: ficam no centro de origem. */
  minutosSemCentro?: number;
  /** De onde o custo saiu (o centro em que a pessoa estava). */
  origem: { codccu: string; nome: string; valor: number }[];
  /** Para onde foi: um contrato por parte, com a fracao das horas aprovadas e o valor (e, quando a rota traz, as horas do centro em minutos). */
  partes: { codccu: string; nome: string; valor: number; pct: number; minutos?: number; minutosSemCentro?: number }[];
};

export type PessoaNoContrato = { nome: string; tipo: "CLT" | "PJ"; valor: number; pct: number; minutos?: number; minutosSemCentro?: number; pctHoras?: number };
export type ContratoDoRateio = { codccu: string; nome: string; total: number; minutos?: number; pessoas: PessoaNoContrato[] };

const centavos = (v: number): number => Math.round(v * 100);

/** Os contratos que receberam custo pelo timesheet, do que mais recebeu para o que menos recebeu, cada um com as pessoas (a que mais pesa primeiro). */
export function contratosDoRateio(lista: ReadonlyArray<PessoaDoRateio>): ContratoDoRateio[] {
  const mapa = new Map<string, { codccu: string; nome: string; centavos: number; pessoas: PessoaNoContrato[]; horas: Map<string, number> }>();
  for (const p of lista) {
    for (const x of p.partes) {
      const a = mapa.get(x.codccu) ?? { codccu: x.codccu, nome: x.nome, centavos: 0, pessoas: [], horas: new Map<string, number>() };
      a.centavos += centavos(x.valor);
      const min = x.minutos;
      if (typeof min === "number") {
        a.pessoas.push({
          nome: p.nome, tipo: p.tipo, valor: x.valor, pct: x.pct, minutos: min, minutosSemCentro: x.minutosSemCentro ?? 0,
          ...(p.minutos ? { pctHoras: min / p.minutos } : {}),
        });
        a.horas.set(chavePessoa(p.nome), min);
      } else {
        a.pessoas.push({ nome: p.nome, tipo: p.tipo, valor: x.valor, pct: x.pct });
      }
      mapa.set(x.codccu, a);
    }
  }
  return Array.from(mapa.values())
    .map((a) => ({
      codccu: a.codccu,
      nome: a.nome,
      total: a.centavos / 100,
      ...(a.horas.size > 0 ? { minutos: Array.from(a.horas.values()).reduce((s, v) => s + v, 0) } : {}),
      pessoas: [...a.pessoas].sort((x, y) => y.valor - x.valor || x.nome.localeCompare(y.nome, "pt-BR")),
    }))
    .sort((x, y) => y.total - x.total || x.nome.localeCompare(y.nome, "pt-BR"));
}

/** O total dividido entre os contratos e o custo das pessoas no mes: tem que ser o mesmo (cada pessoa e' dividida inteira). */
export function conferirContratosDoRateio(lista: ReadonlyArray<PessoaDoRateio>): { dividido: number; custoDasPessoas: number; fecha: boolean } {
  const dividido = contratosDoRateio(lista).reduce((s, c) => s + centavos(c.total), 0) / 100;
  const custoDasPessoas = lista.reduce((s, p) => s + centavos(p.total), 0) / 100;
  return { dividido, custoDasPessoas, fecha: Math.abs(dividido - custoDasPessoas) < 0.005 };
}

/**
 * As horas dos contratos e as horas aprovadas das pessoas: tem que ser o mesmo (cada pessoa tem todas as horas divididas, entre contratos e centro de origem). So' vale quando
 * todas as pessoas trazem as horas (`completo`); cada pessoa conta uma vez, mesmo com CLT e PJ no mesmo mes.
 */
export function conferirHorasDosContratos(lista: ReadonlyArray<PessoaDoRateio>): { dosContratos: number; dasPessoas: number; completo: boolean; fecha: boolean } {
  const completo = lista.length > 0 && lista.every((p) => typeof p.minutos === "number");
  const dosContratos = contratosDoRateio(lista).reduce((s, c) => s + (c.minutos ?? 0), 0);
  const unicas = new Map<string, number>();
  for (const p of lista) if (typeof p.minutos === "number") unicas.set(chavePessoa(p.nome), p.minutos);
  const dasPessoas = Array.from(unicas.values()).reduce((s, v) => s + v, 0);
  return { dosContratos, dasPessoas, completo, fecha: completo && dosContratos === dasPessoas };
}
