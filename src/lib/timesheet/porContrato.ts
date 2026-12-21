// Timesheet: a lista "pessoa a pessoa" do mes (o que a rota /api/custo-pessoal/rateio-timesheet/pessoas devolve) virada do avesso, contrato a contrato (PURO). Cada contrato com as pessoas
// que tiveram custo dividido para ele, o valor e a parte das horas. Soma em centavos inteiros: o total dos contratos e' igual ao total dividido entre as pessoas, ao centavo.

export type PessoaDoRateio = {
  tipo: "CLT" | "PJ";
  nome: string;
  /** Custo da pessoa no mes (antes de dividir). */
  total: number;
  /** De onde o custo saiu (o centro em que a pessoa estava). */
  origem: { codccu: string; nome: string; valor: number }[];
  /** Para onde foi: um contrato por parte, com a fracao das horas aprovadas e o valor. */
  partes: { codccu: string; nome: string; valor: number; pct: number }[];
};

export type PessoaNoContrato = { nome: string; tipo: "CLT" | "PJ"; valor: number; pct: number };
export type ContratoDoRateio = { codccu: string; nome: string; total: number; pessoas: PessoaNoContrato[] };

const centavos = (v: number): number => Math.round(v * 100);

/** Os contratos que receberam custo pelo timesheet, do que mais recebeu para o que menos recebeu, cada um com as pessoas (a que mais pesa primeiro). */
export function contratosDoRateio(lista: ReadonlyArray<PessoaDoRateio>): ContratoDoRateio[] {
  const mapa = new Map<string, { codccu: string; nome: string; centavos: number; pessoas: PessoaNoContrato[] }>();
  for (const p of lista) {
    for (const x of p.partes) {
      const a = mapa.get(x.codccu) ?? { codccu: x.codccu, nome: x.nome, centavos: 0, pessoas: [] };
      a.centavos += centavos(x.valor);
      a.pessoas.push({ nome: p.nome, tipo: p.tipo, valor: x.valor, pct: x.pct });
      mapa.set(x.codccu, a);
    }
  }
  return Array.from(mapa.values())
    .map((a) => ({ codccu: a.codccu, nome: a.nome, total: a.centavos / 100, pessoas: [...a.pessoas].sort((x, y) => y.valor - x.valor || x.nome.localeCompare(y.nome, "pt-BR")) }))
    .sort((x, y) => y.total - x.total || x.nome.localeCompare(y.nome, "pt-BR"));
}

/** O total dividido entre os contratos e o custo das pessoas no mes: tem que ser o mesmo (cada pessoa e' dividida inteira). */
export function conferirContratosDoRateio(lista: ReadonlyArray<PessoaDoRateio>): { dividido: number; custoDasPessoas: number; fecha: boolean } {
  const dividido = contratosDoRateio(lista).reduce((s, c) => s + centavos(c.total), 0) / 100;
  const custoDasPessoas = lista.reduce((s, p) => s + centavos(p.total), 0) / 100;
  return { dividido, custoDasPessoas, fecha: Math.abs(dividido - custoDasPessoas) < 0.005 };
}
