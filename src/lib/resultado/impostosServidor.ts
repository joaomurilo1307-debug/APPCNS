// Impostos lancados em cada centro (so' leitura do banco local; nao escreve nada e nao fala com o Senior). Le as contas de PIS, COFINS e dos outros impostos
// (src/lib/resultado/impostos.ts) mes a mes, nas DUAS bases do custo: data de pagamento e competencia da nota. A regra e' a mesma da tela de custos (/api/custos-conta):
// por competencia, a conta usa o detalhe titulo a titulo quando ele existe e, sem detalhe, cai no mes do pagamento.

import type { prisma as prismaReal } from "@/lib/prisma";
import { COMPETENCIA_FISCAL_ATIVA } from "@/lib/custos/competenciaDaPlanilha";
import { nomeConta } from "@/lib/custos/planoContas";
import { CODIGOS_OUTROS_IMPOSTOS, CODIGOS_PIS_COFINS, type ImpostosLancados } from "./impostos";

export type LancadosPorBase = { pagamento: Map<string, ImpostosLancados>; competencia: Map<string, ImpostosLancados> };

const mesDe = (d: Date) => d.toISOString().slice(0, 7);
const centavos = (v: number) => Math.round(v * 100) / 100;

/** `meses` = os meses da tela (aaaa-mm). Meses fora dela (ex.: nota de dezembro do ano anterior paga em janeiro) nao entram, como na tela de custos. */
export async function impostosLancados(db: typeof prismaReal, meses: ReadonlyArray<string>): Promise<LancadosPorBase> {
  const tipoDaConta = new Map<string, keyof ImpostosLancados>();
  for (const cod of CODIGOS_PIS_COFINS) { const n = nomeConta(cod); if (n) tipoDaConta.set(n, "pisCofins"); }
  for (const cod of CODIGOS_OUTROS_IMPOSTOS) { const n = nomeConta(cod); if (n) tipoDaConta.set(n, "outros"); }
  const nomes = Array.from(tipoDaConta.keys());
  const saida: LancadosPorBase = { pagamento: new Map(), competencia: new Map() };
  if (nomes.length === 0) return saida;

  const [registros, detalhe] = await Promise.all([
    db.custoContaFinanceira.findMany({ where: { contaFinanceira: { in: nomes } }, select: { codccu: true, contaFinanceira: true, competencia: true, valor: true } }),
    db.custoFinanceiroDetalhe.groupBy({ by: ["codccu", "contaFinanceira", "competencia", "competenciaNota"], where: { contaFinanceira: { in: nomes } }, _sum: { valorRateado: true } }),
  ]);

  const somar = (mapa: Map<string, ImpostosLancados>, codccu: string, tipo: keyof ImpostosLancados, mes: string, valor: number) => {
    const i = meses.indexOf(mes);
    if (i < 0) return;
    let e = mapa.get(codccu);
    if (!e) {
      e = { pisCofins: meses.map(() => 0), outros: meses.map(() => 0) };
      mapa.set(codccu, e);
    }
    e[tipo][i] += valor;
  };

  // detalhe por competencia (mes da nota) de cada conta de cada centro
  const porCompetencia = new Map<string, Map<string, number>>();
  for (const g of detalhe) {
    const data = COMPETENCIA_FISCAL_ATIVA && g.competenciaNota ? g.competenciaNota : g.competencia;
    const chave = `${g.codccu}|${g.contaFinanceira}`;
    const m = porCompetencia.get(chave) ?? new Map<string, number>();
    const mes = mesDe(data);
    m.set(mes, centavos((m.get(mes) ?? 0) + (g._sum.valorRateado ?? 0)));
    porCompetencia.set(chave, m);
  }

  // cada conta de cada centro: os pagamentos mes a mes; por competencia, o detalhe quando existe
  const contas = new Map<string, { codccu: string; conta: string; pagamentos: { mes: string; valor: number }[] }>();
  for (const r of registros) {
    const chave = `${r.codccu}|${r.contaFinanceira}`;
    const e = contas.get(chave) ?? { codccu: r.codccu, conta: r.contaFinanceira, pagamentos: [] };
    e.pagamentos.push({ mes: mesDe(r.competencia), valor: r.valor });
    contas.set(chave, e);
  }
  contas.forEach((e, chave) => {
    const tipo = tipoDaConta.get(e.conta);
    if (!tipo) return;
    for (const p of e.pagamentos) somar(saida.pagamento, e.codccu, tipo, p.mes, p.valor);
    const comp = porCompetencia.get(chave);
    if (comp) comp.forEach((valor, mes) => somar(saida.competencia, e.codccu, tipo, mes, valor));
    else for (const p of e.pagamentos) somar(saida.competencia, e.codccu, tipo, p.mes, p.valor);
  });

  for (const mapa of [saida.pagamento, saida.competencia]) {
    mapa.forEach((e) => {
      e.pisCofins = e.pisCofins.map(centavos);
      e.outros = e.outros.map(centavos);
    });
  }
  return saida;
}
