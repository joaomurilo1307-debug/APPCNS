// Rito de Gestao: de onde vem o custo de pessoal de cada centro no Resultado (PURO). Reaproveita as contas de `custoPessoal/noResultado` (as mesmas da tela Custo de pessoal):
//   Pessoas lancadas + Timesheet = Custo do centro; + Rateio ADM = Pessoal no Resultado. Tudo em centavos inteiros. Timesheet e rateio ADM so' mudam o custo de lugar: somando todos os
// centros da empresa dao zero (`conservacaoDePessoal` prova isso na tela). Com o botao "Sem rateio ADM" as linhas ja chegam sem o rateio (a coluna fica em zero).

import { pessoalDoCentro, somarPessoal, temPessoal, type PessoalDoCentro } from "../custoPessoal/noResultado";
import type { LinhaDoResultado } from "../resultado/calculo";

export type CentroDePessoal = {
  codccu: string; nome: string; tipo: LinhaDoResultado["tipo"]; area: LinhaDoResultado["area"]; cliente: string | null; p: PessoalDoCentro;
  /** A parte PJ do "Pessoal no Resultado" do centro (lancado + timesheet + rateio ADM); o CLT e' o resto. Ausente quando a API nao trouxe a abertura do PJ. */
  pj?: number;
};
export type QuadroDePessoal = { centros: CentroDePessoal[]; soma: PessoalDoCentro; /** Soma do PJ dos centros; ausente sem a abertura. */ pj?: number };

const centavos = (v: number): number => Math.round(v * 100);

/** Pessoal de cada centro (que tenha folha, PJ, timesheet ou rateio no periodo) somando os meses de `idx`; do maior para o menor "Pessoal no Resultado". */
export function quadroDePessoal(linhas: ReadonlyArray<LinhaDoResultado>, idx: ReadonlyArray<number>): QuadroDePessoal {
  const pjDe = (l: LinhaDoResultado): number | undefined => (l.pj ? idx.reduce((s, i) => s + centavos(l.pj?.lancado[i] ?? 0) + centavos(l.pj?.timesheet[i] ?? 0) + centavos(l.pj?.rateioAdm[i] ?? 0), 0) / 100 : undefined);
  const centros: CentroDePessoal[] = linhas
    .filter((l) => !!l.pessoal)
    .map((l) => {
      const pj = pjDe(l);
      return { codccu: l.codccu, nome: l.nome, tipo: l.tipo, area: l.area, cliente: l.cliente, p: pessoalDoCentro(l, idx, true), ...(pj !== undefined ? { pj } : {}) };
    })
    .filter((c) => temPessoal(c.p))
    .sort((a, b) => b.p.noResultado - a.p.noResultado || a.nome.localeCompare(b.nome, "pt-BR"));
  const comPj = centros.some((c) => c.pj !== undefined);
  return { centros, soma: somarPessoal(centros.map((c) => c.p)), ...(comPj ? { pj: centros.reduce((s, c) => s + centavos(c.pj ?? 0), 0) / 100 } : {}) };
}

export type Conservacao = { timesheet: number; rateioAdm: number; confere: boolean };

/** O timesheet e o rateio ADM de TODOS os centros da empresa, no periodo: tem que somar zero (o que sai de um centro entra em outro). Com so' parte dos centros nao vale. */
export function conservacaoDePessoal(todas: ReadonlyArray<LinhaDoResultado>, idx: ReadonlyArray<number>): Conservacao {
  const soma = somarPessoal(todas.filter((l) => !!l.pessoal).map((l) => pessoalDoCentro(l, idx, true)));
  return { timesheet: soma.timesheet, rateioAdm: soma.rateioAdm, confere: Math.abs(soma.timesheet) < 0.005 && Math.abs(soma.rateioAdm) < 0.005 };
}
