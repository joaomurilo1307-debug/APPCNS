import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ccusForaDosResultados, escopoDeCustos, escopoDeVisao, podeVerCcu, selecaoEscolhida } from "@/lib/custos/acesso";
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
import { carregarLinhasSemRateio, custoRateado } from "@/lib/timesheet/servidor";
import { rateioAdmDoBanco } from "@/lib/rateioAdm/servidor";
import { movimentosDoRateioAdm, movimentosPjDoRateioAdm, PESO_PESSOAS_PADRAO } from "@/lib/rateioAdm/calculo";
import { CCU_FINANCEIRO, redistribuirImpostos, type ImpostosDoCentro } from "@/lib/resultado/impostos";
import { impostosLancados } from "@/lib/resultado/impostosServidor";

// Resultado operacional: o que e' do lado da RECEITA e do PESSOAL de cada centro de custo (o custo vem da tela de custos, que o navegador junta). So' dados locais:
// abrir a tela nunca consulta o Senior. Cada pessoa ve os centros que ja pode ver nas telas de receita e custo (mesmo escopo, mesmo filtro de area e mesmo filtro de contratos do topo).
// O custo de pessoal e' dado de remuneracao: so' vem para quem tem o modulo restrito "custo_pessoal"; sem ele `pessoal` vai null e o resultado e' "antes do pessoal".
// PJ da sede (aba PJs do DP): conta UMA vez. O valor do DP entra em `pessoal`, no centro de custo que o DP indicou, e `notasPj` traz o que o navegador tira de Custos
// (as notas desses PJ no Senior, conta Servicos Terceiros PJ) nos meses lancados pelo DP. So' vai para quem tem o modulo "custo_pessoal"; para os demais nada muda.
// Timesheet (ligado em 16/12/2026): a folha e o PJ de quem faz timesheet ja chegam divididos pelas horas aprovadas; `centros[].timesheet` informa quanto do `pessoal` de cada centro
// veio dessa divisao (depois - antes; soma zero na empresa) para a tela mostrar de onde vem o custo. So' informa: o `pessoal` ja inclui.
// Rateio ADM (ligado em 16/12/2026, pedido do Joao): o custo de pessoal que fica nos nucleos ADM (CLT e PJ da sede que nao fazem timesheet) SAI dos nucleos e ENTRA nos contratos,
// 60% pelas pessoas e 40% pelo faturamento bruto, mes a mes (src/lib/rateioAdm). Os movimentos de cada mes somam ZERO centavos: o total da empresa nao muda. `centros[].rateioAdm` so'
// informa quanto do `pessoal` veio do rateio. Se o rateio falhar, o custo fica nos nucleos (como antes) e `rateioAdm.erro` avisa a tela.
// Impostos da empresa (17/12/2026, pedido do Joao): o PIS e a COFINS que a empresa paga, lancados quase todos nos centros administrativos, passam para os contratos pela receita bruta de cada
// mes, e os demais impostos vao para o ADM Financeiro (src/lib/resultado/impostos.ts). A conta e' feita com TODOS os contratos (o peso de um depende dos outros); so' os centros que a pessoa ve
// saem em `centros[].impostosEmpresa` (as duas bases do custo: o navegador escolhe). Soma zero em cada mes: o total da empresa nao muda. Falhou? Os impostos ficam onde estao.
// CLT x PJ (Rito de Gestao, 21/12/2026): `centros[].pj` abre o PJ do `pessoal` de cada centro em tres partes (lancado pelo DP, efeito do timesheet e rateio ADM); o CLT e' o resto
// (pessoal - PJ), calculado na tela, entao CLT + PJ e' sempre o `pessoal`, ao centavo. So' informa: se algo falhar `pj` vai null e a tela nao abre o pessoal em CLT e PJ.

const MES_ISO = (m: string) => `${m}-01T00:00:00.000Z`;
const centavos = (v: number) => Math.round(v * 100) / 100;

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
  const selecao = await selecaoEscolhida();
  const hoje = hojeBR();
  const mesAtual = hoje.slice(0, 7);
  const de = COMPETENCIA_PISO.slice(0, 7);
  const meses: string[] = [];
  for (let m = de; m <= mesAtual; m = somaMes(m, 1)) meses.push(m);

  // a receita e' lida de TODOS os contratos: o peso de cada um na divisao dos impostos depende dos outros. So' os centros que a pessoa ve saem na resposta (mais abaixo).
  const contratos = await prisma.medicaoContrato.findMany({ where: { codccu: { not: null } }, select: { numCtr: true, codccu: true } });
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

  // impostos da empresa: nao dependem do acesso ao pessoal (e' custo do Senior). Universo = os centros que entram nos resultados (sem os "fora dos resultados"), sem filtro de escopo.
  let impostosEmpresa: { ativo: boolean; financeiro: string; erro?: boolean } = { ativo: false, financeiro: CCU_FINANCEIRO };
  const impostosPorCentro = new Map<string, { pagamento?: ImpostosDoCentro; competencia?: ImpostosDoCentro }>();
  try {
    const fora = await ccusForaDosResultados(prisma);
    // os demais impostos vao para o ADM Financeiro: se ele estivesse fora dos resultados, esse custo sumiria da soma da empresa; nesse caso nada e' movido
    if (fora.has(CCU_FINANCEIRO)) throw new Error("o ADM Financeiro esta fora dos resultados");
    const lancados = await impostosLancados(prisma, meses);
    const pesos = new Map<string, number[]>();
    receita.forEach((serie, cc) => { if (!fora.has(cc)) pesos.set(cc, alinharAosMeses(serie, meses).receita); });
    for (const base of ["pagamento", "competencia"] as const) {
      const universo = new Map(Array.from(lancados[base].entries()).filter(([cc]) => !fora.has(cc)));
      const resultado = redistribuirImpostos({ nMeses: meses.length, lancados: universo, receita: pesos, financeiro: CCU_FINANCEIRO });
      resultado.forEach((v, cc) => {
        if (fora.has(cc) || !podeVerCcu(visao, cc)) return;
        const atual = impostosPorCentro.get(cc) ?? {};
        atual[base] = v;
        impostosPorCentro.set(cc, atual);
      });
    }
    impostosEmpresa = { ativo: true, financeiro: CCU_FINANCEIRO };
  } catch (e) {
    console.error("[resultado-operacional] impostos da empresa falharam:", e instanceof Error ? e.message : e);
    impostosPorCentro.clear();
    impostosEmpresa = { ativo: false, financeiro: CCU_FINANCEIRO, erro: true };
  }

  // pessoal (CLT): so' com o modulo restrito
  const podePessoal = await podeAcessarModulo(user, "custo_pessoal");
  const pessoal = new Map<string, number[]>();
  let mesesComFolha: string[] = [];
  let pessoalAtualizadoEm: string | null = null;
  let notasPj: AjusteNotaPj[] = [];
  let rateioTimesheet: { ativo: boolean; pessoasRateadas: { clt: number; pj: number }; porMes: { mes: string; pessoas: number; custo: number }[] } | null = null;
  let rateioAdm: { ativo: boolean; pesoPessoas: number; comSemNota: boolean; erro?: boolean; referencias?: { mes: string; referencia: string }[] } | null = null;
  const rateioAdmPorCentro = new Map<string, number[]>();
  const timesheetPorCentro = new Map<string, number[]>();
  const pjPorCentro = new Map<string, { lancado: number[]; timesheet: number[]; rateioAdm: number[] }>();
  let pjDisponivel = true;
  if (podePessoal) {
    // folha CLT e PJ ja divididos pelo timesheet aprovado (a soma dos centros e' a mesma de antes; sem timesheet aprovado nada muda). As linhas de antes ficam guardadas: a diferenca e' o efeito do timesheet.
    const original = await carregarLinhasSemRateio(prisma);
    const rateado = await custoRateado(prisma, original);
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

    // Timesheet: o mesmo custo de antes da divisao pelas horas, centro a centro; `timesheet` = depois - antes (negativo no centro que perdeu custo, positivo no que recebeu)
    const antes = new Map<string, number[]>();
    const somarAntes = (codccu: string, i: number, v: number) => {
      const serie = antes.get(codccu) ?? meses.map(() => 0);
      serie[i] = (serie[i] ?? 0) + v;
      antes.set(codccu, serie);
    };
    for (const l of original.clt) {
      const i = meses.indexOf(l.mes);
      if (i < 0 || !podeVerCcu(visao, l.codccu)) continue;
      somarAntes(l.codccu, i, l.total + l.proLabore);
    }
    for (const l of original.pj) {
      const i = meses.indexOf(l.mes);
      if (i < 0 || !podeVerCcu(visao, l.codccu)) continue;
      somarAntes(l.codccu, i, l.valor);
    }
    for (const codccu of new Set([...Array.from(bruto.keys()), ...Array.from(antes.keys())])) {
      const d = bruto.get(codccu) ?? meses.map(() => 0);
      const a = antes.get(codccu) ?? meses.map(() => 0);
      timesheetPorCentro.set(codccu, meses.map((_, i) => centavos((d[i] ?? 0) - (a[i] ?? 0))));
    }

    // PJ de cada centro (so' o PJ; o CLT e' o resto): o que o DP lancou, o que o timesheet moveu (depois - antes) e, mais abaixo, a parte PJ do rateio ADM
    const pjDo = (codccu: string) => {
      let p = pjPorCentro.get(codccu);
      if (!p) {
        p = { lancado: meses.map(() => 0), timesheet: meses.map(() => 0), rateioAdm: meses.map(() => 0) };
        pjPorCentro.set(codccu, p);
      }
      return p;
    };
    for (const l of original.pj) {
      const i = meses.indexOf(l.mes);
      if (i < 0 || !podeVerCcu(visao, l.codccu)) continue;
      const p = pjDo(l.codccu);
      p.lancado[i] += l.valor;
      p.timesheet[i] -= l.valor;
    }
    for (const r of rateado.pj) {
      const l = r.linha;
      const i = meses.indexOf(l.mes);
      if (i < 0 || !podeVerCcu(visao, l.codccu)) continue;
      pjDo(l.codccu).timesheet[i] += l.valor;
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
      // a parte PJ dos mesmos movimentos: se falhar, so' a abertura do pessoal em CLT e PJ some (o rateio ADM em si ja foi aplicado acima)
      try {
        for (const mv of movimentosPjDoRateioAdm(rat.meses)) {
          const i = meses.indexOf(mv.mes);
          if (i < 0 || !podeVerCcu(visao, mv.codccu)) continue;
          pjDo(mv.codccu).rateioAdm[i] += mv.valor;
        }
      } catch (e) {
        console.error("[resultado-operacional] PJ do rateio ADM falhou:", e instanceof Error ? e.message : e);
        pjDisponivel = false;
      }
      // meses em aberto: a parcela do faturamento usou a proporcao de outro mes (o ultimo fechado); a tela avisa quais
      const referencias = rat.meses.flatMap((m) => (m.faturamentoDe ? [{ mes: m.mes, referencia: m.faturamentoDe }] : []));
      rateioAdm = { ativo: true, pesoPessoas: rat.opcoes.pesoPessoas, comSemNota: rat.opcoes.comSemNota, referencias };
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

  // fichas dos centros: todos os que a pessoa ve e tem receita, folha, imposto lancado ou ficha
  const fichas = await prisma.contrato.findMany({ select: { codccu: true, nome: true, tipo: true, status: true, cliente: true, numero: true, objeto: true, vigenciaInicio: true, vigenciaFim: true, valor: true } });
  const fichaDe = new Map(fichas.map((f) => [f.codccu, f]));
  const todosCcus = [...new Set([...ccusComReceita, ...pessoal.keys(), ...timesheetPorCentro.keys(), ...impostosPorCentro.keys(), ...fichas.map((f) => f.codccu)])].filter((c) => podeVerCcu(visao, c));
  const nomes = await nomesDosCentros(prisma, todosCcus);
  const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
  // o PJ de um centro como a API entrega: tres series em centavos exatos (centro sem PJ = zeros)
  const pjDaApi = (p: { lancado: number[]; timesheet: number[]; rateioAdm: number[] } | undefined) => {
    const exato = (serie: number[] | undefined) => (serie ?? meses.map(() => 0)).map((v) => centavos(v) || 0);
    return { lancado: exato(p?.lancado), timesheet: exato(p?.timesheet), rateioAdm: exato(p?.rateioAdm) };
  };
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
      // a abertura da receita bruta: notas fiscais + notas de debito + medido ainda sem nota (o Rito mostra de que e' feito o faturamento)
      nf: r.nf,
      nd: r.nd,
      pessoal: podePessoal ? pessoal.get(codccu) ?? meses.map(() => 0) : null,
      rateioAdm: podePessoal ? rateioAdmPorCentro.get(codccu) ?? meses.map(() => 0) : null,
      timesheet: podePessoal ? timesheetPorCentro.get(codccu) ?? meses.map(() => 0) : null,
      pj: podePessoal && pjDisponivel ? pjDaApi(pjPorCentro.get(codccu)) : null,
      impostosEmpresa: impostosPorCentro.get(codccu) ?? null,
    };
  });

  const resumo = (ultima?.resumo ?? {}) as { faturamentoErro?: string | null };
  return NextResponse.json(
    {
      hoje, mesAtual, meses, centros, podePessoal, mesesComFolha, pessoalAtualizadoEm, notasPj, rateioTimesheet, rateioAdm, impostosEmpresa,
      // quantos contratos o filtro "Contratos" do topo deixou (null = sem filtro): a tela avisa que os totais sao so' desses
      selecaoAtiva: selecao && selecao.length > 0 ? selecao.length : null,
      medicaoAtualizadaEm: ultima?.finalizadoEm ?? null, faturamentoErro: resumo.faturamentoErro ?? null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
