// Impostos da empresa no Resultado Operacional (PURO, so' calculo). O que a empresa paga por conta propria (guias de PIS, COFINS, IRPJ, CSLL, IPTU e taxas) esta lancado no
// Senior quase todo nos centros administrativos, e por isso o resultado de cada contrato nao mostrava imposto nenhum. Regra pedida pelo Joao em 17/12/2026:
//   - PIS e COFINS (contas 168 e 165): divididos entre os contratos pela RECEITA BRUTA de cada mes (quem fatura mais leva mais);
//   - os demais impostos (IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos socios): vao para o centro ADM Financeiro;
//   - as retencoes das notas continuam saindo da receita: nao contam duas vezes (o que a empresa paga e' o que sobrou depois delas).
// Tudo em centavos inteiros e mes a mes: a soma dos centros depois e' EXATAMENTE a de antes (o resultado da empresa nao muda). Mes sem receita em nenhum contrato nao divide o
// PIS e a COFINS: eles ficam onde foram lancados. So' leitura: nada e' gravado; a tela deixa escolher "onde foram lancados" para ver o Senior como esta.

import { CONTAS_FORA_DO_CUSTO, grupoDaConta } from "../custos/planoContas";
import { PLANO_SENIOR } from "../custos/planoContasSenior";
import { repartirCentavos } from "../timesheet/rateio";

/** COFINS (165) e PIS (168): divididos entre os contratos pela receita. */
export const CODIGOS_PIS_COFINS: ReadonlyArray<number> = [165, 168];

/**
 * Os outros impostos que o custo financeiro conta: contas ativas dos grupos "Impostos e taxas" e "Impostos s/ vendas" que nao sao PIS nem COFINS
 * (IRPJ, CSLL, IPTU, ITR, parcelamento de impostos, taxas e IR dos socios). ISSQN e os retidos (PCC, IRRF) ja ficam fora do custo, como sempre.
 */
export const CODIGOS_OUTROS_IMPOSTOS: ReadonlyArray<number> = PLANO_SENIOR
  .filter(([cod, , , nivel, situacao]) => nivel >= 3 && situacao === "A" && !CODIGOS_PIS_COFINS.includes(cod) && !CONTAS_FORA_DO_CUSTO.has(String(cod)) && ["212", "215"].includes(grupoDaConta(cod).codigo))
  .map(([cod]) => cod);

/** O centro ADM Financeiro: fica com os demais impostos da empresa. */
export const CCU_FINANCEIRO = "102265";

/** Imposto lancado num centro, mes a mes (em reais; alinhado aos meses da tela). */
export type ImpostosLancados = { pisCofins: number[]; outros: number[] };

export type ImpostosDoCentro = {
  /** O que esta lancado neste centro no Senior (PIS, COFINS e os outros impostos), mes a mes. */
  lancado: number[];
  /** O que fica neste centro depois da regra (a parte do PIS e da COFINS nos contratos; os outros impostos no ADM Financeiro), mes a mes. */
  rateado: number[];
};

const emCentavos = (v: number) => Math.round(v * 100);

/**
 * Aplica a regra, mes a mes, em centavos inteiros. `lancados` = o que cada centro tem lancado (so' os centros considerados: quem esta fora dos resultados nao entra);
 * `receita` = receita bruta de cada centro por mes (o peso da divisao do PIS e da COFINS; so' pesa quem fatura); `financeiro` = centro que fica com os demais impostos.
 * Em cada mes a soma de `rateado` de todos os centros e' EXATAMENTE a soma de `lancado`.
 */
export function redistribuirImpostos(e: {
  nMeses: number;
  lancados: ReadonlyMap<string, ImpostosLancados>;
  receita: ReadonlyMap<string, ReadonlyArray<number>>;
  financeiro: string;
}): Map<string, ImpostosDoCentro> {
  const { nMeses, lancados, receita, financeiro } = e;
  const codigos = new Set<string>([...Array.from(lancados.keys()), ...Array.from(receita.keys()), financeiro]);
  const saida = new Map<string, ImpostosDoCentro>();
  codigos.forEach((cc) => saida.set(cc, { lancado: Array.from({ length: nMeses }, () => 0), rateado: Array.from({ length: nMeses }, () => 0) }));

  for (let i = 0; i < nMeses; i++) {
    const lancadoA = new Map<string, number>();
    const lancadoB = new Map<string, number>();
    let piscofins = 0;
    let outros = 0;
    lancados.forEach((l, cc) => {
      const a = emCentavos(l.pisCofins[i] ?? 0);
      const b = emCentavos(l.outros[i] ?? 0);
      if (a !== 0) { lancadoA.set(cc, a); piscofins += a; }
      if (b !== 0) { lancadoB.set(cc, b); outros += b; }
    });

    // peso da divisao do PIS e da COFINS: a receita bruta do mes dos centros que faturam
    const pesos: { cc: string; w: number }[] = [];
    let somaPesos = 0;
    receita.forEach((serie, cc) => {
      const w = emCentavos(serie[i] ?? 0);
      if (w > 0) { pesos.push({ cc, w }); somaPesos += w; }
    });
    const dividir = piscofins !== 0 && somaPesos > 0;
    const partes = new Map<string, number>();
    if (dividir) {
      const cotas = pesos.map((p) => (piscofins * p.w) / somaPesos);
      const centavos = repartirCentavos(piscofins, cotas);
      pesos.forEach((p, k) => partes.set(p.cc, centavos[k]));
    }

    codigos.forEach((cc) => {
      const s = saida.get(cc)!;
      const a = lancadoA.get(cc) ?? 0;
      const b = lancadoB.get(cc) ?? 0;
      s.lancado[i] = (a + b) / 100 || 0;
      // PIS e COFINS: a parte da receita (ou, sem receita no mes, o que ja estava lancado); os outros impostos: tudo no ADM Financeiro
      const depoisA = dividir ? partes.get(cc) ?? 0 : a;
      const depoisB = cc === financeiro ? outros : 0;
      s.rateado[i] = (depoisA + depoisB) / 100 || 0;
    });
  }
  return saida;
}
