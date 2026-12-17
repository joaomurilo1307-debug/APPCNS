import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { escopoDeCustos, escopoDeVisao, podeVerCcu } from "@/lib/custos/acesso";
import { negarSemModulo, podeAcessarModulo } from "@/lib/acesso/servidor";
import { hojeBR } from "@/lib/financeiro/alertas";
import { COMPETENCIA_PISO } from "@/lib/custos/motorCustoContrato";
import { areaDoCentro } from "@/lib/areas";
import { nomesDosCentros } from "@/lib/contratos/aoVivoServidor";
import { somaMes } from "@/lib/medicao/competencia";
import type { DocConc } from "@/lib/medicao/conciliacao";
import { alinharAosMeses, receitaPorCentro } from "@/lib/resultado/receitaPorCentro";
import type { AjusteNotaPj } from "@/lib/pjs/mesclar";
import { ajustesDeNotasPj } from "@/lib/pjs/mesclarServidor";
import { custoRateado } from "@/lib/timesheet/servidor";
import { rateioAdmDoBanco } from "@/lib/rateioAdm/servidor";
import { movimentosDoRateioAdm, PESO_PESSOAS_PADRAO } from "@/lib/rateioAdm/calculo";

// Resultado operacional: o que e' do lado da RECEITA e do PESSOAL de cada centro de custo (o custo vem da tela de custos, que o navegador junta). So' dados locais:
// abrir a tela nunca consulta o Senior. Cada pessoa ve os centros que ja pode ver nas telas de receita e custo (mesmo escopo e mesmo filtro de area do topo).
// O custo de pessoal e' dado de remuneracao: so' vem para quem tem o modulo restrito "custo_pessoal"; sem ele `pessoal` vai null e o resultado e' "antes do pessoal".
// PJ da sede (aba PJs do DP): conta UMA vez. O valor do DP entra em `pessoal`, no centro de custo que o DP indicou, e `notasPj` traz o que o navegador tira de Custos
// (as notas desses PJ no Senior, conta Servicos Terceiros PJ) nos meses lancados pelo DP. So' vai para quem tem o modulo "custo_pessoal"; para os demais nada muda.
// Rateio ADM (ligado em 16/12/2026, pedido do Joao): o custo de pessoal que fica nos nucleos ADM (CLT e PJ da sede que nao fazem timesheet) SAI dos nucleos e ENTRA nos contratos,
// 60% pelas pessoas e 40% pelo faturamento bruto, mes a mes (src/lib/rateioAdm). Os movimentos de cada mes somam ZERO centavos: o total da empresa nao muda. `centros[].rateioAdm` so'
// informa quanto do `pessoal` veio do rateio. Se o rateio falhar, o custo fica nos nucleos (como antes) e `rateioAdm.erro` avisa a tela.

const MES_ISO = (m: string) => `${m}-01T00:00:00.000Z`;

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const user = session.user as any;
  for (const modulo of ["medicao", "custos"] as const) {
    const negado = await negarSemModulo(user, modulo);
    if (negado) return negado;
  }
  const escopo = await escopoDeCustos(prisma, user);
  const visao = await escopoDeVisao(escopo);
  const hoje = hojeBR();
  const mesAtual = hoje.slice(0, 7);
  const de = COMPETENCIA_PISO.slice(0, 7);
  const meses: string[] = [];
  for (let m = de; m <= mesAtual; m = somaMes(m, 1)) meses.push(m);

  const contratos = (await prisma.medicaoContrato.findMany({ where: { codccu: { not: null } }, select: { numCtr: true, codccu: true } }))
    .filter((c) => c.codccu !== null && podeVerCcu(visao, c.codccu));
  const ccusComReceita = [...new Set(contratos.map((c) => c.codccu!))];
  const numeros = contratos.map((c) => c.numCtr);
  const [itens, docs, ultima] = await Promise.all([
    prisma.medicaoItem.findMany({ where: { numCtr: { in: numeros } }, select: { numCtr: true, numPed: true, competencia: true, origem: true, boletim: true, situacao: true, qtd: true, valor: true, dataEmissao: true } }),
    prisma.faturamentoMedicao.findMany({
      where: { codccu: { in: ccusComReceita } },
      select: { chave: true, tipo: true, numero: true, filial: true, serie: true, dataEmissao: true, valor: true, valorLiquido: true, valorDoc: true, codccu: true, competencia: true, origem: true, pedidos: true, situacao: true, duplicadaDe: true, vencimento: true, dataPagamento: true, valorAberto: true },
    }),
    prisma.atualizacaoMedicao.findFirst({ where: { status: "OK" }, orderBy: { finalizadoEm: "desc" }, select: { finalizadoEm: true, resumo: true } }),
  ]);
  const documentos = docs.map((d) => ({
    ...d,
    tipo: d.tipo as "NF" | "ND",
    origem: d.origem as "PEDIDO" | "EMISSAO" | "ACUMULADO",
    dataEmissao: d.dataEmissao.toISOString().slice(0, 10),
    valorLiquido: d.valorLiquido > 0 ? d.valorLiquido : d.valor,
  })) as DocConc[];
  const receita = receitaPorCentro({
    contratos,
    itens: itens.map((i) => ({ ...i, dataEmissao: i.dataEmissao.toISOString().slice(0, 10) })),
    docs: documentos,
    ccusPermitidos: new Set(ccusComReceita),
    de, ate: mesAtual, hoje,
  });

  // pessoal (CLT): so' com o modulo restrito
  const podePessoal = await podeAcessarModulo(user, "custo_pessoal");
  const pessoal = new Map<string, number[]>();
  let mesesComFolha: string[] = [];
  let pessoalAtualizadoEm: string | null = null;
  let notasPj: AjusteNotaPj[] = [];
  let rateioTimesheet: { ativo: boolean; pessoasRateadas: { clt: number; pj: number }; porMes: { mes: string; pessoas: number; custo: number }[] } | null = null;
  let rateioAdm: { ativo: boolean; pesoPessoas: number; comSemNota: boolean; erro?: boolean } | null = null;
  const rateioAdmPorCentro = new Map<string, number[]>();
  if (podePessoal) {
    // folha CLT e PJ ja divididos pelo timesheet aprovado (a soma dos centros e' a mesma de antes; sem timesheet aprovado nada muda)
    const rateado = await custoRateado(prisma);
    rateioTimesheet = { ativo: rateado.info.ativo, pessoasRateadas: rateado.info.pessoasRateadas, porMes: rateado.info.porMes };
    const bruto = new Map<string, number[]>();
    const somar = (codccu: string, i: number, v: number) => {
      const serie = bruto.get(codccu) ?? meses.map(() => 0);
      serie[i] = (serie[i] ?? 0) + v;
      bruto.set(codccu, serie);
    };
    const comFolha = new Set<string>();
    for (const r of rateado.clt) {
      const l = r.linha;
      comFolha.add(l.mes); // meses com folha carregada no banco (qualquer centro), para a tela saber ate onde o custo de pessoal existe
      const i = meses.indexOf(l.mes);
      if (i < 0 || !podeVerCcu(visao, l.codccu)) continue;
      somar(l.codccu, i, l.total + l.proLabore);
    }
    mesesComFolha = meses.filter((m) => comFolha.has(m));
    const ult = await prisma.custoPessoalMes.aggregate({ _max: { atualizadoEm: true } });
    pessoalAtualizadoEm = ult._max.atualizadoEm?.toISOString() ?? null;

    // PJ da sede: o valor lancado pelo DP entra em pessoal, no centro que o DP indicou (os meses com folha CLT seguem sendo so' os da folha)
    for (const r of rateado.pj) {
      const l = r.linha;
      const i = meses.indexOf(l.mes);
      if (i < 0 || !podeVerCcu(visao, l.codccu)) continue;
      somar(l.codccu, i, l.valor);
    }

    // Rateio ADM: o custo dos nucleos ADM sai deles e entra nos contratos (soma zero em cada mes). Os pesos dependem de TODOS os contratos (a conta e' feita sem filtro de escopo);
    // so' os centros que a pessoa ve recebem o movimento. Qualquer erro deixa o custo onde esta (os movimentos so' sao aplicados depois de a conta inteira ficar pronta).
    try {
      const rat = await rateioAdmDoBanco(prisma, { pesoPessoas: PESO_PESSOAS_PADRAO, comSemNota: true }, rateado);
      const movimentos = movimentosDoRateioAdm(rat.meses);
      for (const mv of movimentos) {
        const i = meses.indexOf(mv.mes);
        if (i < 0 || !podeVerCcu(visao, mv.codccu)) continue;
        somar(mv.codccu, i, mv.valor);
        const serie = rateioAdmPorCentro.get(mv.codccu) ?? meses.map(() => 0);
        serie[i] = Math.round((serie[i] + mv.valor) * 100) / 100;
        rateioAdmPorCentro.set(mv.codccu, serie);
      }
      rateioAdm = { ativo: true, pesoPessoas: rat.opcoes.pesoPessoas, comSemNota: rat.opcoes.comSemNota };
    } catch (e) {
      console.error("[resultado-operacional] rateio ADM falhou:", e instanceof Error ? e.message : e);
      rateioAdm = { ativo: false, pesoPessoas: PESO_PESSOAS_PADRAO, comSemNota: true, erro: true };
    }
    for (const [codccu, serie] of bruto) pessoal.set(codccu, serie.map((v) => Math.round(v * 100) / 100));
    // ...e as notas desses PJ no Senior saem de Custos (o navegador aplica), para o mesmo gasto nao contar duas vezes
    try {
      notasPj = (await ajustesDeNotasPj(prisma)).ajustes.filter((a) => podeVerCcu(visao, a.codccu));
    } catch (e) {
      console.error("[resultado-operacional] mescla do PJ da sede falhou:", e instanceof Error ? e.message : e);
    }
  }

  // fichas dos centros: todos os que a pessoa ve e tem receita, folha ou ficha
  const fichas = await prisma.contrato.findMany({ select: { codccu: true, nome: true, tipo: true, status: true, cliente: true, numero: true, objeto: true, vigenciaInicio: true, vigenciaFim: true, valor: true } });
  const fichaDe = new Map(fichas.map((f) => [f.codccu, f]));
  const todosCcus = [...new Set([...ccusComReceita, ...pessoal.keys(), ...fichas.map((f) => f.codccu)])].filter((c) => podeVerCcu(visao, c));
  const nomes = await nomesDosCentros(prisma, todosCcus);
  const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
  const centros = todosCcus.map((codccu) => {
    const f = fichaDe.get(codccu);
    const r = alinharAosMeses(receita.get(codccu), meses);
    return {
      codccu,
      nome: nomes.get(codccu)?.trim() || f?.nome || `CCU ${codccu}`,
      tipo: (f?.tipo === "ADMINISTRATIVO" ? "ADMINISTRATIVO" : "CONTRATO") as "CONTRATO" | "ADMINISTRATIVO",
      status: (f?.status === "ENCERRADO" ? "ENCERRADO" : "ATIVO") as "ATIVO" | "ENCERRADO",
      area: areaDoCentro(codccu),
      cliente: f?.cliente ?? null,
      numero: f?.numero ?? null,
      objeto: f?.objeto ?? null,
      vigenciaInicio: dia(f?.vigenciaInicio),
      vigenciaFim: dia(f?.vigenciaFim),
      valorContrato: f?.valor ?? null,
      receita: r.receita,
      retencoes: r.retencoes,
      semNota: r.semNota,
      pessoal: podePessoal ? pessoal.get(codccu) ?? meses.map(() => 0) : null,
      rateioAdm: podePessoal ? rateioAdmPorCentro.get(codccu) ?? meses.map(() => 0) : null,
    };
  });

  const resumo = (ultima?.resumo ?? {}) as { faturamentoErro?: string | null };
  return NextResponse.json(
    { hoje, mesAtual, meses, centros, podePessoal, mesesComFolha, pessoalAtualizadoEm, notasPj, rateioTimesheet, rateioAdm, medicaoAtualizadaEm: ultima?.finalizadoEm ?? null, faturamentoErro: resumo.faturamentoErro ?? null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
