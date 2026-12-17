// Rateio ADM (so' leitura): le o banco local e monta o rateio de cada mes (calculo.ts). Nao escreve nada, nao fala com o Senior nem com o Vindula.
// Entradas: o custo de pessoal JA dividido pelo timesheet (src/lib/timesheet), a ficha de cada centro e o faturamento bruto de cada centro pela MESMA conciliacao da tela de
// Resultado Operacional (receita bruta = notas fiscais + notas de debito + medido ainda sem nota). Alimenta a aba Rateio ADM (conferencia) e, com os pesos padrao (60% pessoas
// + 40% faturamento, com o medido sem nota), o custo de pessoal do Resultado Operacional (ligado em 16/12/2026; `movimentosDoRateioAdm` em ./calculo.ts).

import type { prisma as prismaReal } from "@/lib/prisma";
import { COMPETENCIA_PISO } from "@/lib/custos/motorCustoContrato";
import { hojeBR } from "@/lib/financeiro/alertas";
import { somaMes } from "@/lib/medicao/competencia";
import type { DocConc } from "@/lib/medicao/conciliacao";
import { alinharAosMeses, receitaPorCentro } from "@/lib/resultado/receitaPorCentro";
import { NUCLEOS_ADM } from "@/lib/custoPessoal/escopo";
import { nomesDosCentros } from "@/lib/contratos/aoVivoServidor";
import { custoRateado, type CustoRateado } from "@/lib/timesheet/servidor";
import { montarRateioAdm, type CentroDaFicha, type MesDoRateioAdm } from "./calculo";

export type OpcoesRateioAdm = {
  /** Peso da parcela de pessoas (0 a 1); o do faturamento e' o que falta para 100%. */
  pesoPessoas: number;
  /** O medido que ainda nao tem nota entra no faturamento (como na receita bruta da tela de Resultado Operacional). */
  comSemNota: boolean;
};

export type RespostaRateioAdm = {
  opcoes: { pesoPessoas: number; pesoFaturamento: number; comSemNota: boolean };
  meses: MesDoRateioAdm[];
  /** Os nucleos ADM de onde sai o custo. */
  origensDoRateio: { codccu: string; nome: string }[];
  mesesFechados: string[];
  atualizadoEm: string | null;
  /** O timesheet aprovado esta dividindo o custo de quem o faz (senao nenhum custo foi dividido por horas ainda). */
  rateioTimesheetAtivo: boolean;
};

const MES_ISO_DIA = (d: Date) => d.toISOString().slice(0, 10);
const centavos = (v: number) => Math.round(v * 100) / 100;

/** `jaRateado`: quem ja calculou o custo dividido pelo timesheet (como o Resultado Operacional) passa o resultado e evita calcular de novo. */
export async function rateioAdmDoBanco(db: typeof prismaReal, opcoes: OpcoesRateioAdm, jaRateado?: CustoRateado): Promise<RespostaRateioAdm> {
  const hoje = hojeBR();
  const mesAtual = hoje.slice(0, 7);
  const de = COMPETENCIA_PISO.slice(0, 7);
  const meses: string[] = [];
  for (let m = de; m <= mesAtual; m = somaMes(m, 1)) meses.push(m);

  // folha CLT e PJ ja divididos pelo timesheet aprovado
  const rateado = jaRateado ?? (await custoRateado(db));

  // faturamento bruto por centro (todos os contratos, sem filtro de escopo: o peso de um contrato depende dos outros)
  const contratos = await db.medicaoContrato.findMany({ where: { codccu: { not: null } }, select: { numCtr: true, codccu: true } });
  const ccusComReceita = Array.from(new Set(contratos.map((c) => c.codccu!)));
  const numeros = contratos.map((c) => c.numCtr);
  const [itens, docs] = await Promise.all([
    db.medicaoItem.findMany({ where: { numCtr: { in: numeros } }, select: { numCtr: true, numPed: true, competencia: true, origem: true, boletim: true, situacao: true, qtd: true, valor: true, dataEmissao: true } }),
    db.faturamentoMedicao.findMany({
      where: { codccu: { in: ccusComReceita } },
      select: { chave: true, tipo: true, numero: true, filial: true, serie: true, dataEmissao: true, valor: true, valorLiquido: true, valorDoc: true, codccu: true, competencia: true, origem: true, pedidos: true, situacao: true, duplicadaDe: true, vencimento: true, dataPagamento: true, valorAberto: true },
    }),
  ]);
  const documentos = docs.map((d) => ({
    ...d,
    tipo: d.tipo as "NF" | "ND",
    origem: d.origem as "PEDIDO" | "EMISSAO" | "ACUMULADO",
    dataEmissao: MES_ISO_DIA(d.dataEmissao),
    valorLiquido: d.valorLiquido > 0 ? d.valorLiquido : d.valor,
  })) as DocConc[];
  const receita = receitaPorCentro({
    contratos,
    itens: itens.map((i) => ({ ...i, dataEmissao: MES_ISO_DIA(i.dataEmissao) })),
    docs: documentos,
    ccusPermitidos: new Set(ccusComReceita),
    de, ate: mesAtual, hoje,
  });
  const faturamento = new Map<string, number[]>();
  receita.forEach((serie, cc) => {
    const r = alinharAosMeses(serie, meses);
    faturamento.set(cc, meses.map((_, i) => Math.max(0, centavos(opcoes.comSemNota ? r.receita[i] : r.receita[i] - r.semNota[i]))));
  });

  // ficha e nome de cada centro (contrato ou administrativo)
  const fichas = await db.contrato.findMany({ select: { codccu: true, nome: true, tipo: true } });
  const codigos = new Set<string>([...fichas.map((f) => f.codccu), ...Array.from(faturamento.keys()), ...rateado.clt.map((r) => r.linha.codccu), ...rateado.pj.map((r) => r.linha.codccu)]);
  const nomes = await nomesDosCentros(db, Array.from(codigos)).catch(() => new Map<string, string>());
  const fichaDe = new Map(fichas.map((f) => [f.codccu, f]));
  const centros = new Map<string, CentroDaFicha>();
  codigos.forEach((cc) => {
    const f = fichaDe.get(cc);
    centros.set(cc, { nome: nomes.get(cc)?.trim() || f?.nome || `CCU ${cc}`, tipo: f?.tipo === "ADMINISTRATIVO" ? "ADMINISTRATIVO" : "CONTRATO" });
  });
  const origens = new Map<string, string>(NUCLEOS_ADM.map((n): [string, string] => [n.codccu, n.nome]));

  const [fechados, ultima] = await Promise.all([
    db.custoPessoalFechamento.findMany({ select: { mes: true } }),
    db.custoPessoalMes.aggregate({ _max: { atualizadoEm: true } }),
  ]);
  const mesesFechados = fechados.map((f) => f.mes).sort();
  // mes em aberto = depois do ultimo mes fechado (o faturamento dele ainda esta sendo lancado); se nenhum mes foi fechado ainda, nenhum e' tratado como aberto
  const ultimoFechado = mesesFechados.length ? mesesFechados[mesesFechados.length - 1] : null;
  const mesesAbertos = ultimoFechado ? meses.filter((m) => m > ultimoFechado) : [];

  return {
    opcoes: { pesoPessoas: opcoes.pesoPessoas, pesoFaturamento: 1 - opcoes.pesoPessoas, comSemNota: opcoes.comSemNota },
    meses: montarRateioAdm({ meses, clt: rateado.clt, pj: rateado.pj, origens, centros, faturamento, pesoPessoas: opcoes.pesoPessoas, mesesAbertos }),
    origensDoRateio: NUCLEOS_ADM.map((n) => ({ codccu: n.codccu, nome: n.nome })),
    mesesFechados,
    atualizadoEm: ultima._max.atualizadoEm?.toISOString() ?? null,
    rateioTimesheetAtivo: rateado.info.ativo,
  };
}
