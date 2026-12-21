// Rito de Gestao, visao de uma AREA: do resultado dos contratos ao resultado da area, depois do custo dos ADM que atendem so' essa area (PURO). E' a mesma conta que o Resultado Operacional
// faz na visao por area: "Total dos contratos" menos a linha "ADM da area". Aqui os dois lados aparecem separados para o resultado dos contratos continuar igual ao do cartao.
//   ADM de area (CCU): 102295 = Engenharia; 102285 e 102305 = Ambiental (src/lib/areas.ts). Os demais nucleos ADM sao a estrutura da empresa e so' aparecem na visao da empresa.

import { repartirAdm } from "../areas";
import { margemDe, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";
import { composicaoAdm, resumirNumero, somar, type AreaDoRito, type NucleoAdm, type RealizadoDoAno } from "./calculos";

export type MesDaArea = { faturamento: number; resultadoContratos: number; admDaArea: number; resultadoDaArea: number };
export type QuadroDaArea = {
  area: AreaDoRito;
  /** Os nucleos ADM da area com custo ou pessoal no ano, do maior para o menor acumulado (vazio = a area nao tem ADM proprio). */
  nucleos: NucleoAdm[];
  /** Os 12 meses do ano (mes sem dado = zeros). */
  meses: MesDaArea[];
  /** De janeiro ate o mes de referencia: os numeros que a faixa de conferencia compara com o Resultado Operacional. */
  acumulado: MesDaArea & { margemContratos: number | null; margemDaArea: number | null };
};

export function quadroDaArea(linhas: ReadonlyArray<LinhaDoResultado>, meses: ReadonlyArray<string>, ano: number, mesRef: number, opcoes: Opcoes, area: AreaDoRito, real: RealizadoDoAno): QuadroDaArea {
  const { admArea } = repartirAdm(linhas, area, false);
  const nucleos = composicaoAdm(admArea, meses, ano, mesRef, opcoes);
  const s = real.areas[area];
  const adm = Array.from({ length: 12 }, (_, i) => somar(nucleos.map((n) => n.total[i] ?? 0)));
  const doMes = Array.from({ length: 12 }, (_, i): MesDaArea => ({
    faturamento: s.faturamento[i] ?? 0,
    resultadoContratos: s.resultado[i] ?? 0,
    admDaArea: adm[i],
    resultadoDaArea: somar([s.resultado[i] ?? 0, -adm[i]]),
  }));
  const faturamento = resumirNumero(s.faturamento, real.temDado, mesRef).acumulado;
  const resultadoContratos = resumirNumero(s.resultado, real.temDado, mesRef).acumulado;
  const admDaArea = resumirNumero(adm, real.temDado, mesRef).acumulado;
  const resultadoDaArea = somar([resultadoContratos, -admDaArea]);
  return {
    area, nucleos, meses: doMes,
    acumulado: { faturamento, resultadoContratos, admDaArea, resultadoDaArea, margemContratos: margemDe(resultadoContratos, faturamento), margemDaArea: margemDe(resultadoDaArea, faturamento) },
  };
}
