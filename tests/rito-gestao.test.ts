import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANO_MAXIMO, ANO_MINIMO, acumular, anoValido, composicaoAdm, contratosDoAno, mesDoAnoAnterior, mesesDoAno, pareto, realizadoDoAno, resumirMargem, resumirNumero, rotuloDoMesNaPlanilha, somar, textoDoPeriodo, ultimoMesComDado, variacaoPct,
  type ContratoDoRito, type ResumoDoNumero,
} from "../src/lib/rito/calculos";
import { quadroDaArea } from "../src/lib/rito/areaAdm";
import { semSinalDaDre } from "../src/lib/rito/categorias";
import { coberturaEmMeses, mediaUltimosMeses, medidoPorMes, resumirCarteira } from "../src/lib/rito/carteira";
import { comparativoPorAno } from "../src/lib/rito/comercial";
import { TOLERANCIA, conferirComResultadoOperacional, type EntradaDaConferencia } from "../src/lib/rito/conferencia";
import { fecharDivisoes, recebidoECedido, type Fechamento } from "../src/lib/rito/fechamento";
import { abreviar, areaSuave, caminhoSuave, escalaDoEixo, faixaDoMiniGrafico, maisProximo, retanguloArredondado, trechos } from "../src/lib/rito/curva";
import {
  CHAVE_DOS_FILTROS_SALVOS, PARAMETROS_DE_CALCULO, PARAMETROS_SALVOS, enderecoDoResultadoOperacional, enderecoTemFiltros, filtrosAlterados, filtrosGuardados, filtrosParaGuardar, guardarFiltros, lerFiltros, lerFiltrosGuardados,
  type FiltrosDoRito, type QuaisControlesAparecem,
} from "../src/lib/rito/filtros";
import { indicesDoAnoAteOMes, linhaDoCcu } from "../src/lib/rito/gaveta";
import { contaDeQuemPreocupa, contaDeQuemSustenta, lerOMes, type EntradaDaLeitura, type Leitura } from "../src/lib/rito/leitura";
import { conservacaoDePessoal, quadroDePessoal } from "../src/lib/rito/pessoal";
import { diferencaDaConta, partesDoAno } from "../src/lib/rito/partes";
import { metricaDoPasso, ponteDoAno, type PassoDaPonte } from "../src/lib/rito/ponte";
import {
  ID_CLT, ID_IMPOSTOS, ID_LANCADO, ID_PESSOAL, ID_PJ, ID_RATEIO, ID_RESIDUO, ID_TIMESHEET, ajustarCentavos, altasEQuedas, centrosDaConta, contasDoEscopo, detalheDaComposicao, explicar, listaDaNatureza, listaDeMargem, listaPorArea, listaPorCentro,
  listaPorConta, listaPorTipo, mesAnteriorDe, periodoAcumulado, periodoDoMes, pjDoPessoal, porImpacto, porValor,
  type DimensaoDaExplicacao, type EntradaDeExplicacao, type Explicacao, type ItemDeVariacao, type Lista, type MetricaId, type PeriodoDaVariacao,
} from "../src/lib/rito/variacao";
import type { ContaDoContrato, ContratoCusto } from "../src/lib/custos/agregacao";
import { META_FECHAMENTO } from "../src/lib/comercial/regras";
import type { PropostaLeve } from "../src/lib/comercial/tipos";
import { juntarCentros, margemDe, resumir, somarSeries, type Area, type FichaDoCentro, type LinhaDoResultado, type Opcoes, type PjDoCentro } from "../src/lib/resultado/calculo";
import { montarComposicao } from "../src/lib/resultado/composicao";
import { montarLinhas, type CentroDaApi } from "../src/lib/resultado/montar";
import { movimentosDoRateioAdm, movimentosPjDoRateioAdm, type MesDoRateioAdm } from "../src/lib/rateioAdm/calculo";
import { conferirContratosDoRateio, contratosDoRateio, type PessoaDoRateio } from "../src/lib/timesheet/porContrato";
import { MODULOS, PAPEIS_DO_SISTEMA, POR_ID, moduloPermitido, nivelDoModulo, type NivelAcesso } from "../src/lib/acesso/catalogo";

// Rito de Gestao: calculos do painel (resultado, carteira e comercial) e acesso ao modulo. Dados INVENTADOS (centros 901 a 906 nao existem; nomes e valores sao de teste).
// Nada e' digitado na tela: tudo sai dos dados que os modulos ja tem.

const LIQ: Opcoes = { liquida: true, comPessoal: true };
const BRUTA: Opcoes = { liquida: false, comPessoal: true };
const m12 = (v: number[]): number[] => [...v, ...Array.from({ length: 12 - v.length }, () => 0)];
const sim12 = (v: boolean[]): boolean[] => [...v, ...Array.from({ length: 12 - v.length }, () => false)];

const ficha = (codccu: string, tipo: FichaDoCentro["tipo"], area: Area | null): FichaDoCentro => ({
  codccu, nome: `CCU ${codccu}`, tipo, status: "ATIVO", area, cliente: null, numero: null, objeto: null, vigenciaInicio: null, vigenciaFim: null, valorContrato: null,
});
const linha = (f: FichaDoCentro, s: { receita: number[]; retencoes?: number[]; custo: number[]; pessoal?: number[] | null }): LinhaDoResultado => ({
  ...f, receita: s.receita, retencoes: s.retencoes ?? s.receita.map(() => 0), custo: s.custo, pessoal: s.pessoal === undefined ? s.receita.map(() => 0) : s.pessoal,
});

const MESES = ["2026-01", "2026-02", "2026-03"];
const ENG = linha(ficha("901", "CONTRATO", "ENGENHARIA"), { receita: [1000, 2000, 0], retencoes: [100, 200, 0], custo: [300, 500, 0], pessoal: [200, 400, 0] });
const AMB = linha(ficha("902", "CONTRATO", "AMBIENTAL"), { receita: [500, 500, 500], custo: [100, 100, 100], pessoal: [50, 50, 50] });
const SEM = linha(ficha("903", "CONTRATO", null), { receita: [100, 0, 0], custo: [10, 0, 0], pessoal: null });
const ADM = linha(ficha("904", "ADMINISTRATIVO", "ADMINISTRATIVO"), { receita: [0, 0, 0], custo: [30, 30, 30], pessoal: [20, 20, 20] });
const ADM_ENG = linha(ficha("102295", "ADMINISTRATIVO", "ENGENHARIA"), { receita: [0, 0, 0], custo: [5, 5, 5], pessoal: [5, 5, 5] });
const PARADO = linha(ficha("905", "CONTRATO", "AMBIENTAL"), { receita: [0, 0, 0], custo: [0, 0, 0], pessoal: [0, 0, 0] });
const TODAS = [ENG, AMB, SEM, ADM, ADM_ENG, PARADO];

// ------------------------------------------------------------------------------------------------ realizado do ano

test("soma e acumulado em centavos: sem erro de ponto flutuante", () => {
  assert.deepEqual(acumular([0.1, 0.2, 0.3]), [0.1, 0.3, 0.6]);
  assert.equal(somar([0.1, 0.2]), 0.3);
  assert.equal(somar([]), 0);
});

test("realizado do ano: separa por area, mantem o contrato sem area na empresa e o lucro e' o resultado de todos os centros", () => {
  const r = realizadoDoAno(TODAS, MESES, 2026, LIQ);
  assert.deepEqual(r.temDado, [true, true, true, false, false, false, false, false, false, false, false, false]);
  assert.deepEqual(r.areas.ENGENHARIA.faturamento.slice(0, 3), [900, 1800, 0]);
  assert.deepEqual(r.areas.ENGENHARIA.resultado.slice(0, 3), [400, 900, 0]);
  assert.deepEqual(r.areas.AMBIENTAL.resultado.slice(0, 3), [350, 350, 350]);
  assert.deepEqual(r.semArea.resultado.slice(0, 3), [90, 0, 0]);
  assert.deepEqual(r.empresa.faturamento.slice(0, 3), [1500, 2300, 500]);
  assert.deepEqual(r.empresa.resultado.slice(0, 3), [840, 1250, 350]);
  assert.deepEqual(r.empresa.custoAdm.slice(0, 3), [60, 60, 60]);
  assert.deepEqual(r.empresa.lucro.slice(0, 3), [780, 1190, 290]);
  MESES.forEach((_, i) => assert.equal(r.empresa.lucro[i], resumir(TODAS, [i], LIQ).resultado, "o lucro e' o resultado do motor do Resultado Operacional somando todos os centros"));
  assert.ok(r.empresa.faturamento.slice(3).every((v) => v === 0) && r.empresa.lucro.slice(3).every((v) => v === 0), "meses sem dado ficam zerados");
  // pela receita bruta a base e' a receita
  assert.equal(realizadoDoAno(TODAS, MESES, 2026, BRUTA).areas.ENGENHARIA.faturamento[0], 1000);
});

test("realizado do ano: cada ano so' enxerga os proprios meses (ano sem dado nao compara)", () => {
  const dois = linha(ficha("901", "CONTRATO", "ENGENHARIA"), { receita: [1000, 3000], custo: [100, 200], pessoal: [0, 0] });
  const meses = ["2026-12", "2027-01"];
  const a26 = realizadoDoAno([dois], meses, 2026, LIQ);
  const a27 = realizadoDoAno([dois], meses, 2027, LIQ);
  const a25 = realizadoDoAno([dois], meses, 2025, LIQ);
  assert.equal(a26.temDado.filter(Boolean).length, 1);
  assert.equal(a26.empresa.faturamento[11], 1000);
  assert.equal(a27.empresa.faturamento[0], 3000);
  assert.equal(a27.empresa.resultado[0], 2800);
  assert.equal(a25.temDado.some(Boolean), false);
  assert.equal(ultimoMesComDado(a26.temDado), 11);
  assert.equal(ultimoMesComDado(a25.temDado), -1);
  assert.deepEqual(mesesDoAno(2027).slice(0, 2), ["2027-01", "2027-02"]);
});

test("a soma das areas (mais os contratos sem area) fecha com a empresa ao centavo, mesmo com centavos soltos", () => {
  const a = linha(ficha("1", "CONTRATO", "ENGENHARIA"), { receita: [0.1, 33.33], custo: [0.07, 11.11], pessoal: [0.01, 0.01] });
  const b = linha(ficha("2", "CONTRATO", "AMBIENTAL"), { receita: [0.2, 66.67], custo: [0.03, 22.22], pessoal: [0.02, 0.02] });
  const c = linha(ficha("3", "CONTRATO", null), { receita: [0.3, 0.01], custo: [0.01, 0], pessoal: null });
  const adm = linha(ficha("4", "ADMINISTRATIVO", "ADMINISTRATIVO"), { receita: [0, 0], custo: [0.05, 0.09], pessoal: [0.04, 0.03] });
  const todas = [a, b, c, adm];
  const r = realizadoDoAno(todas, ["2026-01", "2026-02"], 2026, LIQ);
  for (let i = 0; i < 2; i++) {
    assert.equal(r.empresa.resultado[i], somar([r.areas.ENGENHARIA.resultado[i], r.areas.AMBIENTAL.resultado[i], r.semArea.resultado[i]]));
    assert.equal(r.empresa.faturamento[i], somar([r.areas.ENGENHARIA.faturamento[i], r.areas.AMBIENTAL.faturamento[i], r.semArea.faturamento[i]]));
    assert.equal(r.empresa.lucro[i], somar([resumir(todas, [i], LIQ).resultado]), "o lucro e' o resultado de todos os centros, em centavos");
  }
});

// ------------------------------------------------------------------------------------------------ um numero ao longo do ano (sem meta digitada)

test("resumir um numero: mes, acumulado, media so' dos meses com dado e o mes anterior", () => {
  const v = m12([100, 300, 0, 200]);
  const t = sim12([true, true, false, true]);
  assert.deepEqual(resumirNumero(v, t, 3), { mes: 200, acumulado: 600, media: 200, mesAnterior: null }, "o mes anterior (marco) nao tem dado");
  assert.deepEqual(resumirNumero(v, t, 1), { mes: 300, acumulado: 400, media: 200, mesAnterior: 100 });
  assert.equal(resumirNumero(v, t, 0).mesAnterior, null, "janeiro nao tem mes anterior");
  assert.equal(resumirNumero(v, t, 99).mes, 0, "mes de referencia acima de dezembro e' limitado a dezembro");
  assert.equal(resumirNumero(v, t, -4).mes, 100, "abaixo de janeiro e' limitado a janeiro");
  const vazio = resumirNumero(m12([]), sim12([]), 5);
  assert.equal(vazio.media, null, "sem nenhum mes com dado nao ha media");
  assert.equal(vazio.acumulado, 0);
  assert.equal(vazio.mes, 0);
  const centavos = resumirNumero(m12([0.1, 0.2]), sim12([true, true]), 1);
  assert.equal(centavos.acumulado, 0.3, "centavos nao acumulam erro de ponto flutuante");
  assert.equal(centavos.media, 0.15);
});

test("margem do mes e do acumulado; sem faturamento nao existe margem", () => {
  const m = resumirMargem(m12([400, 900]), m12([1000, 2000]), 1);
  assert.equal(m.mes, 0.45);
  assert.equal(m.acumulada, 1300 / 3000);
  const sem = resumirMargem(m12([100]), m12([0]), 0);
  assert.equal(sem.mes, null);
  assert.equal(sem.acumulada, null);
  const negativa = resumirMargem(m12([-50]), m12([1000]), 0);
  assert.equal(negativa.mes, -0.05, "prejuizo = margem negativa");
});

test("comparacao com o ano anterior: mesmo mes do ano passado; sem base nao ha variacao", () => {
  assert.equal(mesDoAnoAnterior("2027-03"), "2026-03");
  assert.equal(mesDoAnoAnterior("2027-3"), null);
  assert.equal(mesDoAnoAnterior(""), null);
  assert.equal(variacaoPct(110, 100), 0.1);
  assert.equal(variacaoPct(50, -100), 1.5);
  assert.equal(variacaoPct(10, 0), null);
  assert.equal(variacaoPct(10, 0.2), null);
});

// ------------------------------------------------------------------------------------------------ por contrato, Pareto e custo ADM

test("por contrato: filtra a area, acumula ate o mes de referencia, calcula a margem e ignora contrato sem movimento", () => {
  const eng = contratosDoAno(TODAS, MESES, 2026, 1, LIQ, "ENGENHARIA");
  assert.deepEqual(eng.map((c) => c.codccu), ["901"]);
  assert.deepEqual(eng[0].resultado.slice(0, 3), [400, 900, 0]);
  assert.deepEqual(eng[0].base.slice(0, 3), [900, 1800, 0]);
  assert.equal(eng[0].acumulado, 1300);
  assert.equal(eng[0].baseAcumulada, 2700);
  assert.equal(eng[0].margem, 1300 / 2700);
  const todas = contratosDoAno(TODAS, MESES, 2026, 2, LIQ, "todas");
  assert.deepEqual(todas.map((c) => c.codccu).sort(), ["901", "902", "903"], "centro administrativo e contrato parado ficam de fora");
  assert.equal(todas.find((c) => c.codccu === "902")!.acumulado, 1050);
  assert.deepEqual(contratosDoAno(TODAS, MESES, 2026, 2, LIQ, "AMBIENTAL").map((c) => c.codccu), ["902"]);
  const bruta = contratosDoAno(TODAS, MESES, 2026, 0, BRUTA, "ENGENHARIA");
  assert.equal(bruta[0].baseAcumulada, 1000);
  assert.equal(bruta[0].acumulado, 500);
  const soCusto = linha(ficha("906", "CONTRATO", "AMBIENTAL"), { receita: [0, 0, 0], custo: [100, 0, 0], pessoal: [0, 0, 0] });
  const c = contratosDoAno([soCusto], MESES, 2026, 0, LIQ, "todas")[0];
  assert.equal(c.acumulado, -100);
  assert.equal(c.margem, null, "sem receita nao existe margem");
  assert.deepEqual(contratosDoAno([ENG], MESES, 2030, 0, LIQ, "todas"), [], "ano sem dado: nenhum contrato");
});

test("Pareto: ordena, acumula so' os positivos e classifica A (ate 80%), B (ate 95%) e C", () => {
  const p = pareto([{ chave: "d", valor: 5 }, { chave: "a", valor: 50 }, { chave: "e", valor: -10 }, { chave: "c", valor: 15 }, { chave: "b", valor: 30 }]);
  assert.deepEqual(p.map((x) => x.chave), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(p.map((x) => x.faixa), ["A", "A", "B", "C", "C"]);
  assert.deepEqual(p.map((x) => x.acumulada), [0.5, 0.8, 0.95, 1, 1]);
  assert.deepEqual(p.map((x) => x.participacao), [0.5, 0.3, 0.15, 0.05, 0]);
  assert.deepEqual(pareto([]), []);
  const negativos = pareto([{ chave: "x", valor: -5 }, { chave: "y", valor: -1 }]);
  assert.deepEqual(negativos.map((x) => x.faixa), ["C", "C"]);
  assert.ok(negativos.every((x) => x.participacao === 0 && x.acumulada === 1));
});

test("custo ADM por nucleo: total, acumulado, participacao, media dos meses anteriores e ADM de area", () => {
  const n = composicaoAdm(TODAS, MESES, 2026, 2, LIQ);
  assert.deepEqual(n.map((x) => x.codccu), ["904", "102295"]);
  assert.equal(n[0].acumulado, 150);
  assert.equal(n[0].ultimoMes, 50);
  assert.equal(n[0].mediaAnteriores, 50);
  assert.equal(n[0].deArea, null);
  assert.equal(n[1].deArea, "ENGENHARIA");
  assert.equal(n[0].participacao, 150 / 180);
  assert.equal(n[1].participacao, 30 / 180);
  const r = realizadoDoAno(TODAS, MESES, 2026, LIQ);
  assert.equal(somar(r.empresa.custoAdm.slice(0, 3)), 180, "a composicao fecha com o custo ADM do painel");
  assert.equal(somar(n.map((x) => x.acumulado)), 180);
  assert.equal(composicaoAdm(TODAS, MESES, 2026, 0, LIQ)[0].mediaAnteriores, null, "primeiro mes: sem media anterior");
  assert.deepEqual(composicaoAdm([ENG, AMB], MESES, 2026, 1, LIQ), [], "sem centro administrativo: lista vazia");
});

// ------------------------------------------------------------------------------------------------ carteira (Receita e Medicao)

test("carteira: contratado, medido e saldo do conjunto; medido acima do contratado e' contado a parte", () => {
  const r = resumirCarteira([{ valorContratado: 1000, valorMedido: 400 }, { valorContratado: 500, valorMedido: 650.5 }]);
  assert.equal(r.contratado, 1500);
  assert.equal(r.medido, 1050.5);
  assert.equal(r.saldo, 449.5);
  assert.ok(Math.abs((r.pctMedido as number) - 1050.5 / 1500) < 1e-12);
  assert.equal(r.contratos, 2);
  assert.equal(r.acimaDoContratado, 1);
  assert.deepEqual(resumirCarteira([]), { contratado: 0, medido: 0, saldo: 0, pctMedido: null, contratos: 0, acimaDoContratado: 0 });
  assert.equal(resumirCarteira([{ valorContratado: 0, valorMedido: 10 }]).pctMedido, null, "sem valor contratado nao ha percentual");
});

test("medido por mes: soma os contratos mes a mes em centavos exatos e ignora meses de outro ano", () => {
  const contratos = [
    { serie: [{ mes: "2026-01", valor: 0.1 }, { mes: "2026-02", valor: 100 }, { mes: "2025-12", valor: 999 }] },
    { serie: [{ mes: "2026-01", valor: 0.2 }, { mes: "2026-12", valor: 50.55 }] },
  ];
  const m = medidoPorMes(contratos, 2026);
  assert.equal(m.length, 12);
  assert.equal(m[0], 0.3);
  assert.equal(m[1], 100);
  assert.equal(m[5], 0);
  assert.equal(m[11], 50.55);
  assert.equal(somar(m), 150.85);
  assert.deepEqual(medidoPorMes([], 2026), m12([]));
});

test("media dos ultimos meses com dado e cobertura do saldo em meses", () => {
  const v = m12([100, 200, 0, 400, 500, 600]);
  const t = sim12([true, true, false, true, true, true]);
  assert.equal(mediaUltimosMeses(v, t, 5), 500, "jun, mai e abr");
  assert.equal(mediaUltimosMeses(v, t, 3), 233.33, "pula o mes sem dado: abr, fev e jan");
  assert.equal(mediaUltimosMeses(v, t, 5, 2), 550);
  assert.equal(mediaUltimosMeses(v, t, 0), 100);
  assert.equal(mediaUltimosMeses(v, t, 99), 500, "mes de referencia limitado a dezembro: continua contando so' os meses com dado");
  assert.equal(mediaUltimosMeses(v, sim12([]), 5), null, "sem nenhum mes com dado");
  assert.equal(coberturaEmMeses(1000, 250), 4);
  assert.equal(coberturaEmMeses(0, 250), null, "sem saldo a medir");
  assert.equal(coberturaEmMeses(-50, 250), null, "saldo negativo");
  assert.equal(coberturaEmMeses(1000, null), null, "sem medicao recente");
  assert.equal(coberturaEmMeses(1000, 0), null, "media zero");
});

// ------------------------------------------------------------------------------------------------ comercial (regras do modulo Comercial)

const proposta = (ano: number, status: string, valor: number | null, n: number): PropostaLeve => ({
  id: `p-${ano}-${n}`, numero: String(n), ano, cliente: "Cliente de teste", objeto: "Objeto de teste", contato: null, responsavel: "Pessoa de teste", setor: null,
  valor, status, dataSolicitacao: null, dataEnvio: null, dataStatus: null, motivo: null, origem: "teste", atualizadoEm: "2026-01-01T00:00:00.000Z",
});

test("comparativo por ano: usa as regras do indicador do modulo Comercial; aditivo fica fora do apresentado e e' contado a parte", () => {
  const props = [
    proposta(2025, "SIM", 200, 1), proposta(2025, "NÃO", 800, 2),
    proposta(2026, "SIM", 100, 3), proposta(2026, "NÃO", 300, 4), proposta(2026, "ADITIVO", 50, 5),
  ];
  const r = comparativoPorAno(props);
  assert.deepEqual(r.map((a) => a.ano), [2025, 2026], "do mais antigo para o mais novo");
  const a26 = r[1];
  assert.equal(a26.apresentado, 400, "o aditivo nao entra no valor apresentado");
  assert.equal(a26.ganho, 100);
  assert.equal(a26.naoGanho, 300);
  assert.equal(a26.ganhas, 1);
  assert.ok(Math.abs((a26.taxa as number) - 0.25) < 1e-9);
  assert.equal(a26.meta, META_FECHAMENTO);
  assert.equal(a26.metaAtingida, true);
  assert.deepEqual(a26.aditivos, { quantidade: 1, valor: 50 });
  const a25 = r[0];
  assert.equal(a25.apresentado, 1000);
  assert.ok(Math.abs((a25.taxa as number) - 0.2) < 1e-9);
  assert.deepEqual(a25.aditivos, { quantidade: 0, valor: 0 });
  assert.deepEqual(comparativoPorAno(props, 1).map((a) => a.ano), [2026], "so' o ano mais recente");
  assert.deepEqual(comparativoPorAno([]), []);
});

// ------------------------------------------------------------------------------------------------ ano valido e acesso ao modulo

test("ano valido: de 2026 (a competencia so' vale dai) ate 2040", () => {
  assert.equal(anoValido(ANO_MINIMO), true);
  assert.equal(anoValido(ANO_MAXIMO), true);
  for (const x of [ANO_MINIMO - 1, ANO_MAXIMO + 1, 2026.5, "2026", null, undefined, Number.NaN]) assert.equal(anoValido(x), false, String(x));
});

test("modulo rito_gestao: restrito e sem origem; ADMIN entra, os demais so' com liberacao; so' consulta", () => {
  const def = POR_ID.get("rito_gestao");
  assert.ok(def, "modulo cadastrado no catalogo");
  assert.equal(def.restrito, true);
  assert.equal(def.href, "/rito-de-gestao");
  assert.equal(def.origem, undefined);
  assert.equal(MODULOS.filter((m) => m.href === "/rito-de-gestao").length, 1);
  const nenhuma = new Map<string, boolean>();
  for (const papel of PAPEIS_DO_SISTEMA) assert.equal(moduloPermitido(def, papel, nenhuma), papel === "ADMIN", papel);
  assert.equal(moduloPermitido(def, "COLABORADOR", new Map([["rito_gestao", true]])), true);
  assert.equal(moduloPermitido(def, "COLABORADOR", new Map([["rito_gestao", false]])), false);
  const liberado = new Map([["rito_gestao", true]]);
  assert.equal(nivelDoModulo(def, "COLABORADOR", liberado, new Map<string, NivelAcesso>([["rito_gestao", "VER"]])), "VER");
  assert.equal(nivelDoModulo(def, "COLABORADOR", nenhuma, new Map()), null, "sem liberacao nao ha nivel");
});

// ------------------------------------------------------------------------------------------------ filtros (os mesmos do Resultado Operacional) e texto do periodo

const CTX = { temCompetencia: true, podePessoal: true };
const params = (q: string): URLSearchParams => new URLSearchParams(q);
const FILTROS_PADRAO: FiltrosDoRito = { area: "todas", cliente: "", liquida: true, tipo: "todos", base: "pagamento", comPessoal: true, impNosContratos: true, rateioAdmNos: true, juntar: true };
const TUDO_ALTERADO: FiltrosDoRito = { area: "ENGENHARIA", cliente: "Cliente A", liquida: false, tipo: "proprio", base: "competencia", comPessoal: false, impNosContratos: false, rateioAdmNos: false, juntar: false };
const TODOS_OS_CONTROLES: QuaisControlesAparecem = { podePessoal: true, mostrarImpostos: true, mostrarRateioAdm: true, mostrarJuntar: true, temCompetencia: true, periodoAlterado: false };

test("filtros do Rito: sem parametros sao os padroes do Resultado Operacional e cada parametro muda so' o seu criterio", () => {
  assert.deepEqual(lerFiltros(params(""), CTX), FILTROS_PADRAO);
  assert.deepEqual(lerFiltros(params("vis=ENGENHARIA&cli=Cliente%20A&rec=bruta&tipo=proprio&base=competencia&pes=0&imp=0&rad=0&junto=0"), CTX), TUDO_ALTERADO);
  assert.equal(lerFiltros(params("vis=AMBIENTAL"), CTX).area, "AMBIENTAL");
  assert.equal(lerFiltros(params("tipo=reembolsavel"), CTX).tipo, "reembolsavel");
  assert.deepEqual(lerFiltros(params("rec=bruta"), CTX), { ...FILTROS_PADRAO, liquida: false }, "so' o criterio pedido muda");
});

test("filtros do Rito: valor desconhecido, em outra caixa ou sem permissao volta ao padrao e nunca quebra a tela", () => {
  for (const q of ["vis=XYZ", "vis=engenharia", "rec=xxx", "tipo=xxx", "base=foo", "pes=2", "imp=9", "rad=x", "junto=y", "cli="]) assert.deepEqual(lerFiltros(params(q), CTX), FILTROS_PADRAO, q);
  assert.equal(lerFiltros(params("base=competencia"), { temCompetencia: false, podePessoal: true }).base, "pagamento", "sem custo por competencia no Senior so' existe a data de pagamento");
  assert.equal(lerFiltros(params(""), { temCompetencia: true, podePessoal: false }).comPessoal, false, "sem acesso ao pessoal o custo de pessoal nunca entra");
  assert.equal(lerFiltros(params("pes=1"), { temCompetencia: true, podePessoal: false }).comPessoal, false);
});

test("filtros alterados: lista so' o que foge do padrao e so' o que a tela mostra para a pessoa", () => {
  assert.deepEqual(filtrosAlterados(FILTROS_PADRAO, "", TODOS_OS_CONTROLES), []);
  assert.deepEqual(
    filtrosAlterados({ ...TUDO_ALTERADO, area: "AMBIENTAL", tipo: "reembolsavel" }, "Cliente A", { ...TODOS_OS_CONTROLES, periodoAlterado: true }),
    ["Período", "Visão", "Cliente", "Receita bruta", "Custos reembolsáveis", "Custo por competência", "Antes do pessoal", "Impostos onde foram lançados", "Sem rateio ADM", "210 e 230 separados"],
  );
  const semControles: QuaisControlesAparecem = { podePessoal: false, mostrarImpostos: false, mostrarRateioAdm: false, mostrarJuntar: false, temCompetencia: false, periodoAlterado: false };
  assert.deepEqual(filtrosAlterados(TUDO_ALTERADO, "", semControles), ["Visão", "Receita bruta", "Custos próprios"], "controle que a pessoa nao ve nao conta como alterado");
  assert.deepEqual(filtrosAlterados({ ...FILTROS_PADRAO, cliente: "Nome que nao existe" }, "", TODOS_OS_CONTROLES), [], "cliente fora da lista e' ignorado");
});

test("endereco do Resultado Operacional: mesmos criterios e mesmo periodo; o que o Rito le, o Resultado Operacional entende (ida e volta)", () => {
  assert.equal(enderecoDoResultadoOperacional(FILTROS_PADRAO, "", "", ""), "/resultado-operacional");
  assert.equal(enderecoDoResultadoOperacional(FILTROS_PADRAO, "", "2026-01", "2026-11"), "/resultado-operacional?de=2026-01&ate=2026-11");
  const todos = enderecoDoResultadoOperacional(TUDO_ALTERADO, "Cliente A", "2026-01", "2026-03");
  assert.equal(todos, "/resultado-operacional?de=2026-01&ate=2026-03&vis=ENGENHARIA&cli=Cliente+A&tipo=proprio&base=competencia&pes=0&imp=0&rad=0&junto=0", "na receita bruta do Rito o Resultado Operacional abre na liquida: o resultado e' o mesmo");
  const chaves = Array.from(new URL(todos, "http://exemplo.teste").searchParams.keys()).filter((k) => k !== "de" && k !== "ate");
  assert.deepEqual(chaves, PARAMETROS_DE_CALCULO.filter((k) => k !== "rec"), "cada parametro de calculo tem o seu lugar no endereco (a receita bruta nao vai: o resultado operacional comeca sempre na receita liquida)");
  assert.equal(enderecoDoResultadoOperacional(TUDO_ALTERADO, "", "", "").includes("cli="), false, "cliente que nao existe nao vai para o endereco");
  let combinacoes = 0;
  for (const area of ["todas", "ENGENHARIA", "AMBIENTAL"] as const) {
    for (const tipo of ["todos", "proprio", "reembolsavel"] as const) {
      for (const base of ["pagamento", "competencia"] as const) {
        for (const liquida of [true, false]) for (const comPessoal of [true, false]) for (const impNosContratos of [true, false]) for (const rateioAdmNos of [true, false]) for (const juntar of [true, false]) {
          const f: FiltrosDoRito = { area, cliente: "", liquida, tipo, base, comPessoal, impNosContratos, rateioAdmNos, juntar };
          const url = enderecoDoResultadoOperacional(f, "", "2026-01", "2026-06");
          assert.deepEqual(lerFiltros(new URL(url, "http://exemplo.teste").searchParams, CTX), { ...f, liquida: true }, url);
          combinacoes++;
        }
      }
    }
  }
  assert.equal(combinacoes, 3 * 3 * 2 * 2 * 2 * 2 * 2 * 2);
});

test("texto do periodo: de janeiro ao mes de referencia; com so' janeiro nao repete o mes", () => {
  assert.equal(textoDoPeriodo(10, "novembro de 2026"), "janeiro a novembro de 2026");
  assert.equal(textoDoPeriodo(11, "dezembro de 2026"), "janeiro a dezembro de 2026");
  assert.equal(textoDoPeriodo(0, "janeiro de 2026"), "janeiro de 2026");
  assert.equal(textoDoPeriodo(-1, "janeiro de 2026"), "janeiro de 2026", "mes invalido nao gera 'janeiro a janeiro'");
});

test("planilha: so' o mes em andamento leva asterisco no titulo", () => {
  assert.equal(rotuloDoMesNaPlanilha("2026-12", "2026-12", "dez/26"), "dez/26*");
  assert.equal(rotuloDoMesNaPlanilha("2026-11", "2026-12", "nov/26"), "nov/26", "mes fechado fica como esta");
  assert.equal(rotuloDoMesNaPlanilha("2026-11", "", "nov/26"), "nov/26", "sem mes em andamento informado, nenhum titulo recebe asterisco");
  assert.equal(rotuloDoMesNaPlanilha("", "", "?"), "?", "texto vazio nao casa com 'sem mes em andamento'");
});

// ------------------------------------------------------------------------------------------------ conferencia com o Resultado Operacional

const confere = (rito: EntradaDaConferencia["rito"], extra: Partial<EntradaDaConferencia> = {}) => conferirComResultadoOperacional({ linhas: TODAS, idx: [0, 1, 2], opcoes: LIQ, area: "todas", cliente: "", rito, ...extra });

test("conferencia (empresa): faturamento, resultado, custo ADM e lucro do Rito contra o motor do Resultado Operacional, ao centavo", () => {
  const certo = confere({ faturamento: 4300, resultado: 2440, custoAdm: 180, lucro: 2260 });
  assert.deepEqual(certo.itens.map((i) => i.id), ["faturamento", "resultado", "custoAdm", "lucro"]);
  assert.deepEqual(certo.itens.map((i) => i.ro), [4300, 2440, 180, 2260], "o lado do Resultado Operacional sai de `resumir` sobre as mesmas linhas");
  assert.ok(certo.itens.every((i) => i.bate && i.diferenca === 0));
  assert.equal(certo.bate, true);
  assert.equal(certo.divergentes, 0);
  assert.equal(TOLERANCIA, 0.015);
  const umCentavo = confere({ faturamento: 4300.01, resultado: 2440, custoAdm: 180, lucro: 2260 });
  assert.equal(umCentavo.bate, true, "um centavo e' arredondamento");
  const doisCentavos = confere({ faturamento: 4300.02, resultado: 2440, custoAdm: 180, lucro: 2260 });
  assert.equal(doisCentavos.bate, false, "dois centavos ja e' diferenca de verdade");
  assert.equal(doisCentavos.itens[0].diferenca, 0.02);
  assert.equal(doisCentavos.divergentes, 1);
});

test("conferencia: o numero errado do Rito e' acusado so' onde diverge", () => {
  const errado = confere({ faturamento: 4300, resultado: 2441, custoAdm: 180, lucro: 2261 });
  assert.deepEqual(errado.itens.filter((i) => !i.bate).map((i) => i.id), ["resultado", "lucro"]);
  assert.equal(errado.itens[1].diferenca, 1);
  assert.equal(errado.bate, false);
  assert.equal(errado.divergentes, 2);
  const semNada = confere({ faturamento: 0, resultado: 0, custoAdm: 0, lucro: 0 });
  assert.equal(semNada.bate, false, "zerado nao bate com uma empresa que tem movimento");
  assert.equal(semNada.divergentes, 4);
});

test("conferencia (area e cliente): so' os contratos, sem custo ADM nem lucro; o ADM da area fica fora, como na linha 'Total dos contratos'", () => {
  const eng = confere({ faturamento: 2700, resultado: 1300, custoAdm: null, lucro: null }, { area: "ENGENHARIA" });
  assert.deepEqual(eng.itens.map((i) => i.id), ["faturamento", "resultado"]);
  assert.equal(eng.bate, true);
  assert.equal(eng.itens[1].ro, 1300, "o ADM de Engenharia (102295) nao entra: com ele seria 1270");
  const a = { ...ENG, cliente: "Cliente A" };
  const b = { ...AMB, cliente: "Cliente B" };
  const cli = confere({ faturamento: 2700, resultado: 1300, custoAdm: null, lucro: null }, { linhas: [a, b, ADM], cliente: "Cliente A" });
  assert.deepEqual(cli.itens.map((i) => i.id), ["faturamento", "resultado"]);
  assert.equal(cli.bate, true);
  const vazia = confere({ faturamento: 0, resultado: 0, custoAdm: null, lucro: null }, { linhas: [ADM], area: "AMBIENTAL" });
  assert.equal(vazia.bate, true, "area sem contrato: tudo zero, sem NaN");
  assert.ok(vazia.itens.every((i) => i.rito === 0 && i.ro === 0 && Object.is(i.diferenca, 0)));
});

// ------------------------------------------------------------------------------------------------ ponte da receita ao lucro

const CONTRATOS = TODAS.filter((l) => l.tipo === "CONTRATO");
const CENTROS_ADM = TODAS.filter((l) => l.tipo === "ADMINISTRATIVO");
const passo = (p: ReturnType<typeof ponteDoAno>, id: string) => p.find((x) => x.id === id)!;

test("ponte da receita ao lucro (receita liquida): cada passo sai do motor do Resultado Operacional e a conta fecha", () => {
  const p = ponteDoAno(CONTRATOS, CENTROS_ADM, [0, 1, 2], LIQ);
  assert.deepEqual(p.map((x) => x.id), ["receita", "retencoes", "liquida", "custos", "pessoal", "resultado", "adm", "lucro"]);
  assert.deepEqual(p.map((x) => x.valor), [4600, 300, 4300, 1110, 750, 2440, 180, 2260]);
  assert.deepEqual(p.map((x) => x.tipo), ["total", "menos", "subtotal", "menos", "menos", "subtotal", "menos", "total"]);
  assert.ok(Math.abs((passo(p, "resultado").pct as number) - 2440 / 4300) < 1e-12, "os percentuais sao sobre a receita liquida");
  assert.ok(Math.abs((passo(p, "lucro").pct as number) - 2260 / 4300) < 1e-12);
  assert.equal(passo(p, "liquida").valor - passo(p, "custos").valor - passo(p, "pessoal").valor, passo(p, "resultado").valor, "liquida - custos - pessoal = resultado");
  assert.equal(passo(p, "resultado").valor - passo(p, "adm").valor, passo(p, "lucro").valor, "resultado - custo ADM = lucro");
  const r = resumir(CONTRATOS, [0, 1, 2], LIQ);
  assert.equal(passo(p, "resultado").valor, r.resultado, "o mesmo numero do Resultado Operacional");
});

test("ponte: na receita bruta nao ha retencoes nem receita liquida, e sem pessoal nao ha o passo de pessoal", () => {
  const bruta = ponteDoAno(CONTRATOS, CENTROS_ADM, [0, 1, 2], BRUTA);
  assert.deepEqual(bruta.map((x) => x.id), ["receita", "custos", "pessoal", "resultado", "adm", "lucro"]);
  assert.deepEqual(bruta.map((x) => x.valor), [4600, 1110, 750, 2740, 180, 2560]);
  assert.ok(Math.abs((passo(bruta, "resultado").pct as number) - 2740 / 4600) < 1e-12, "na bruta a base dos percentuais e' a receita bruta");
  const semPessoal = ponteDoAno(CONTRATOS, CENTROS_ADM, [0, 1, 2], { liquida: true, comPessoal: false });
  assert.deepEqual(semPessoal.map((x) => x.id), ["receita", "retencoes", "liquida", "custos", "resultado", "adm", "lucro"]);
  assert.deepEqual(semPessoal.map((x) => x.valor), [4600, 300, 4300, 1110, 3190, 105, 3085]);
});

test("ponte: o imposto da empresa sai de dentro de Custos e vira passo proprio, sem mudar o resultado; sem ADM a ponte termina no resultado", () => {
  const comImposto = { ...ENG, impostos: [10, 20, 0] };
  const p = ponteDoAno([comImposto, AMB, SEM, PARADO], null, [0, 1, 2], LIQ);
  assert.deepEqual(p.map((x) => x.id), ["receita", "retencoes", "liquida", "custos", "impostos", "pessoal", "resultado"]);
  assert.equal(passo(p, "impostos").valor, 30);
  assert.equal(passo(p, "custos").valor, 1080, "1.110 de custo total menos 30 de imposto");
  assert.equal(passo(p, "resultado").valor, 2440, "o imposto ja estava no custo: o resultado nao muda");
  assert.equal(passo(p, "resultado").tipo, "total", "sem ADM (area ou cliente) o resultado operacional e' o ultimo passo");
});

test("ponte sem receita: nenhum percentual e nenhum numero invalido", () => {
  const p = ponteDoAno([PARADO], [ADM], [0, 1, 2], LIQ);
  assert.deepEqual(p.map((x) => x.valor), [0, 0, 0, 0, 0, 0, 150, -150]);
  assert.ok(p.every((x) => x.pct === null && Number.isFinite(x.valor)));
  assert.deepEqual(ponteDoAno([], null, [], LIQ).map((x) => x.valor), [0, 0, 0, 0, 0, 0], "sem linha nenhuma tudo e' zero");
});

// ------------------------------------------------------------------------------------------------ gaveta do contrato

test("gaveta do contrato: abre pelo CCU; 210 e 230 abrem a linha junta; ADM e codigo desconhecido nao abrem nada", () => {
  const c = (codccu: string, tipo = "CONTRATO") => ({ codccu, tipo });
  const separadas = [c("901"), c("210"), c("230"), c("904", "ADMINISTRATIVO")];
  assert.equal(linhaDoCcu(separadas, "901"), separadas[0]);
  assert.equal(linhaDoCcu(separadas, "210"), separadas[1], "separados: cada centro abre o seu");
  assert.equal(linhaDoCcu(separadas, "904"), null, "o centro administrativo nao tem gaveta");
  assert.equal(linhaDoCcu(separadas, "999"), null);
  const juntas = [c("901"), c("210+230"), c("904", "ADMINISTRATIVO")];
  assert.equal(linhaDoCcu(juntas, "210"), juntas[1]);
  assert.equal(linhaDoCcu(juntas, "230"), juntas[1]);
  assert.equal(linhaDoCcu(juntas, "210+230"), juntas[1]);
  assert.equal(linhaDoCcu(juntas, "901"), juntas[0]);
  assert.equal(linhaDoCcu([c("901")], "210"), null, "sem a linha junta, o 210 nao abre nada");
  for (const vazio of [null, undefined, ""]) assert.equal(linhaDoCcu(juntas, vazio), null);
});

test("periodo da gaveta: de janeiro ao mes de referencia, so' do ano escolhido e so' dos meses que existem", () => {
  const meses = ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-12", "2027-01"];
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2026, 1), [2, 3]);
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2026, 11), [2, 3, 4, 5]);
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2026, 0), [2]);
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2027, 0), [6]);
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2030, 5), [], "ano sem dado");
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2026, 99), [2, 3, 4, 5], "acima de dezembro vale dezembro");
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2026, -3), [2], "abaixo de janeiro vale janeiro");
  assert.deepEqual(indicesDoAnoAteOMes(meses, 2026, Number.NaN), [], "mes de referencia invalido: nenhum mes");
  assert.deepEqual(indicesDoAnoAteOMes([], 2026, 5), []);
});

// ------------------------------------------------------------------------------------------------ geometria dos graficos

test("curva: trechos de uma serie com buracos", () => {
  assert.deepEqual(trechos([1, 2, null, 3, undefined, Number.NaN, 4, 5]), [[0, 1], [3], [6, 7]]);
  assert.deepEqual(trechos([]), []);
  assert.deepEqual(trechos([null, undefined]), []);
  assert.deepEqual(trechos([0, 0, 0]), [[0, 1, 2]], "zero e' valor, nao buraco");
  assert.deepEqual(trechos([Number.POSITIVE_INFINITY, 1]), [[1]], "numero invalido tambem separa os trechos");
});

test("curva suave: passa por todos os pontos, fica plana onde a serie muda de direcao e nao inventa picos", () => {
  assert.equal(caminhoSuave([]), "");
  assert.equal(caminhoSuave([{ x: 10, y: 20 }]), "M10,20");
  assert.equal(caminhoSuave([{ x: 0, y: 0 }, { x: 30, y: 30 }]), "M0,0 C10,10 20,20 30,30", "dois pontos: uma reta");
  assert.equal(
    caminhoSuave([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }, { x: 30, y: 0 }]),
    "M0,0 C3.33,3.33 6.67,10 10,10 C13.33,10 16.67,10 20,10 C23.33,10 26.67,3.33 30,0",
    "o topo plano fica plano",
  );
  const serie = [0, 5, 3, 8, 8, 2, 2, 7].map((y, i) => ({ x: i * 10, y }));
  const numeros = (caminhoSuave(serie).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const ordenadas = numeros.filter((_, i) => i % 2 === 1);
  assert.ok(ordenadas.length > 0 && ordenadas.every((y) => y >= 0 && y <= 8), "a curva nunca passa de 8 nem fica abaixo de 0");
  assert.equal(areaSuave([], 50), "");
  assert.equal(areaSuave([{ x: 0, y: 0 }, { x: 30, y: 30 }], 50), "M0,0 C10,10 20,20 30,30 L30,50 L0,50 Z", "a area fecha ate a linha de base");
});

test("crosshair e eixo: mes mais proximo, escala com o zero e o mesmo passo para cima e para baixo", () => {
  assert.equal(maisProximo(14, [0, 10, 20]), 1);
  assert.equal(maisProximo(-5, [0, 10, 20]), 0);
  assert.equal(maisProximo(99, [0, 10, 20]), 2);
  assert.equal(maisProximo(5, [0, 10]), 0, "empate: fica o primeiro");
  assert.equal(maisProximo(5, []), -1);
  assert.deepEqual(escalaDoEixo(0, 0), { min: 0, max: 1, marcas: [0, 1] }, "sem valor nenhum: eixo de 0 a 1");
  assert.deepEqual(escalaDoEixo(Number.NaN, Number.NaN), { min: 0, max: 1, marcas: [0, 1] });
  assert.deepEqual(escalaDoEixo(0, 3_200_000), { min: 0, max: 4_000_000, marcas: [0, 1_000_000, 2_000_000, 3_000_000, 4_000_000] });
  assert.deepEqual(escalaDoEixo(-500, 1200), { min: -500, max: 1500, marcas: [-500, 0, 500, 1000, 1500] }, "negativo e positivo com o mesmo passo");
  assert.deepEqual(escalaDoEixo(-900, -100), { min: -1000, max: 250, marcas: [-1000, -750, -500, -250, 0, 250] }, "so' negativos: o zero continua no eixo");
  const faixas: Array<[number, number]> = [[-3, 7], [0, 0.0004], [-1e7, 2e6], [5, 9]];
  for (const [mn, mx] of faixas) {
    const e = escalaDoEixo(mn, mx);
    assert.ok(e.marcas.includes(0) && e.min <= Math.min(mn, 0) && e.max >= Math.max(mx, 0), `${mn} a ${mx}`);
  }
});

test("retangulo arredondado: raio por canto, nunca maior que a metade do lado", () => {
  assert.equal(retanguloArredondado(0, 0, 10, 10, [2, 2, 0, 0]), "M2,0 H8 A2,2 0 0 1 10,2 V10 H0 V2 A2,2 0 0 1 2,0 Z", "ponta dos dados arredondada e base reta");
  assert.equal(retanguloArredondado(0, 0, 10, 4, [9, 9, 9, 9]), "M2,0 H8 A2,2 0 0 1 10,2 V2 A2,2 0 0 1 8,4 H2 A2,2 0 0 1 0,2 V2 A2,2 0 0 1 2,0 Z", "raio maior que a metade do lado e' reduzido");
  assert.equal(retanguloArredondado(0, 0, 10, 10, [-3, 0, 0, 0]), "M0,0 H10 V10 H0 V0 Z", "raio negativo vira zero");
});

test("numero curto do eixo: milhoes, milhares e unidades, com sinal", () => {
  assert.equal(abreviar(1_234_567), "1,2 mi");
  assert.equal(abreviar(2_000_000), "2 mi");
  assert.equal(abreviar(750_000), "750 mil");
  assert.equal(abreviar(980), "980");
  assert.equal(abreviar(0), "0");
  assert.equal(abreviar(-2_500_000), "-2,5 mi");
  assert.equal(abreviar(-3_400), "-3 mil");
});

test("mini grafico dos cartoes: a faixa nunca e' menor que 25% da grandeza do valor, entao variacao pequena fica quase reta e no meio do quadro", () => {
  const perto = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
  const f100 = faixaDoMiniGrafico(100, 100);
  assert.ok(perto(f100.lo, 84) && perto(f100.hi, 116), "valor constante: faixa de 25% do valor, com folga de 14% de cada lado");
  const f0 = faixaDoMiniGrafico(0, 0);
  assert.ok(perto(f0.lo, -0.64) && perto(f0.hi, 0.64), "tudo zero: faixa de 1, nunca zero");
  const f1000 = faixaDoMiniGrafico(0, 1000);
  assert.ok(perto(f1000.lo, -140) && perto(f1000.hi, 1140), "variacao grande: a faixa e' a propria variacao, com folga de 14%");
  const casos: Array<[number, number]> = [[0, 0], [100, 100], [999, 1001], [0, 1000], [-500, 300], [-900, -100], [5, 9], [1e6, 1.0001e6], [-3, -3]];
  for (const [min, max] of casos) {
    const { lo, hi } = faixaDoMiniGrafico(min, max);
    assert.ok(lo < min && hi > max, `${min} a ${max}: a faixa envolve todos os valores`);
    assert.ok(perto((lo + hi) / 2, (min + max) / 2), `${min} a ${max}: a faixa e' centrada nos valores`);
    assert.ok((max - min) / (hi - lo) <= 1 / 1.28 + 1e-9, `${min} a ${max}: os valores ocupam no maximo 78% do quadro`);
    const grande = Math.max(Math.abs(min), Math.abs(max));
    if (grande > 0) assert.ok(hi - lo >= grande * 0.25 * 1.28 - 1e-9, `${min} a ${max}: a faixa tem pelo menos 25% da grandeza do valor (mais a folga)`);
  }
  const quase = faixaDoMiniGrafico(999, 1001);
  assert.ok((1001 - 999) / (quase.hi - quase.lo) < 0.01, "valores quase iguais ocupam menos de 1% do quadro: curva quase reta");
});

// ------------------------------------------------------------------------------------------------ rotulo da DRE e visao de uma area

const MENOS = "\u2212"; // o sinal de menos de verdade, que o Rito usa nos textos (o hifen deixa o sinal sozinho no fim da linha)

test("rotulo da DRE sem o sinal: tira o (-) da frente e mais nada", () => {
  assert.equal(semSinalDaDre(`(${MENOS}) Custo de pessoal`), "Custo de pessoal");
  assert.equal(semSinalDaDre("(-) Impostos da empresa"), "Impostos da empresa", "tambem com hifen");
  assert.equal(semSinalDaDre(`( ${MENOS} )   Custo ADM`), "Custo ADM", "com espacos");
  assert.equal(semSinalDaDre("Faturamento (receita líquida)"), "Faturamento (receita líquida)");
  assert.equal(semSinalDaDre(`Custo (${MENOS}) no meio`), `Custo (${MENOS}) no meio`, "so' o sinal da frente sai");
  assert.equal(semSinalDaDre(""), "");
});

test("visao de uma area: o resultado dos contratos fica como esta e o ADM da area sai depois; area sem ADM proprio nao tem desconto", () => {
  const real = realizadoDoAno(TODAS, MESES, 2026, LIQ);
  const eng = quadroDaArea(TODAS, MESES, 2026, 2, LIQ, "ENGENHARIA", real);
  assert.deepEqual(eng.nucleos.map((n) => n.codccu), ["102295"], "so' o ADM que atende a area entra (o ADM da empresa fica fora)");
  assert.deepEqual(
    eng.meses.slice(0, 3).map((m) => [m.faturamento, m.resultadoContratos, m.admDaArea, m.resultadoDaArea]),
    [[900, 400, 10, 390], [1800, 900, 10, 890], [0, 0, 10, -10]],
  );
  assert.ok(eng.meses.slice(3).every((m) => m.faturamento === 0 && m.resultadoContratos === 0 && m.admDaArea === 0 && m.resultadoDaArea === 0), "mes sem dado fica zerado");
  assert.deepEqual([eng.acumulado.faturamento, eng.acumulado.resultadoContratos, eng.acumulado.admDaArea, eng.acumulado.resultadoDaArea], [2700, 1300, 30, 1270]);
  assert.equal(eng.acumulado.margemContratos, 1300 / 2700);
  assert.equal(eng.acumulado.margemDaArea, 1270 / 2700);
  assert.deepEqual(eng.meses.map((m) => m.resultadoContratos), real.areas.ENGENHARIA.resultado, "o resultado dos contratos e' o mesmo do cartao");
  // ambiental: nao ha ADM de area nos dados, entao o resultado da area e' o dos contratos
  const amb = quadroDaArea(TODAS, MESES, 2026, 2, LIQ, "AMBIENTAL", real);
  assert.deepEqual(amb.nucleos, []);
  assert.equal(amb.acumulado.admDaArea, 0);
  assert.equal(amb.acumulado.resultadoContratos, 1050);
  assert.equal(amb.acumulado.resultadoDaArea, 1050);
});

// ------------------------------------------------------------------------------------------------ filtros guardados entre uma tela e outra

const armazemFalso = (inicial: Record<string, string> = {}) => {
  const dados = new Map<string, string>(Object.entries(inicial));
  return {
    dados,
    getItem: (k: string): string | null => dados.get(k) ?? null,
    setItem: (k: string, v: string): void => { dados.set(k, v); },
    removeItem: (k: string): void => { dados.delete(k); },
  };
};
const armazemBloqueado = {
  getItem: (): string | null => { throw new Error("armazenamento bloqueado"); },
  setItem: (): void => { throw new Error("armazenamento bloqueado"); },
  removeItem: (): void => { throw new Error("armazenamento bloqueado"); },
};

test("filtros guardados: so' a aba, o periodo e os filtros de calculo, em ordem fixa e com valor curto; a gaveta aberta fica de fora", () => {
  const p = new URLSearchParams(`junto=0&mes=9&det=9001&detm=ro&ccu=901&aba=contratos&ano=2026&vis=ENGENHARIA&rec=bruta&x=1&cli=${"a".repeat(121)}&tipo=`);
  assert.equal(filtrosParaGuardar(p), "aba=contratos&ano=2026&mes=9&vis=ENGENHARIA&rec=bruta&junto=0");
  assert.equal(filtrosParaGuardar(new URLSearchParams("")), "", "sem filtro nenhum nao ha o que guardar");
  assert.equal(filtrosParaGuardar(new URLSearchParams("det=9001&ccu=901&x=1")), "", "so' a gaveta aberta: nada a guardar");
  assert.deepEqual([...PARAMETROS_SALVOS], ["aba", "ano", "mes", ...PARAMETROS_DE_CALCULO], "a aba e o periodo mais todos os filtros de calculo");
});

test("filtros guardados: ida e volta com acento, espaco e simbolos; texto adulterado so' devolve as chaves conhecidas", () => {
  const origem = new URLSearchParams();
  origem.set("aba", "contratos");
  origem.set("cli", "Ação & Cia Ltda");
  origem.set("mes", "11");
  origem.set("ano", "2026");
  assert.deepEqual(filtrosGuardados(filtrosParaGuardar(origem)), { aba: "contratos", ano: "2026", mes: "11", cli: "Ação & Cia Ltda" });
  assert.deepEqual(filtrosGuardados(`x=1&mes=5&det=9&cli=${"b".repeat(200)}&aba=`), { mes: "5" }, "chave desconhecida, valor enorme e valor vazio ficam de fora");
});

test("filtros guardados: texto vazio, ausente, so' de chaves desconhecidas ou grande demais nao restaura nada", () => {
  assert.equal(filtrosGuardados(null), null);
  assert.equal(filtrosGuardados(undefined), null);
  assert.equal(filtrosGuardados(""), null);
  assert.equal(filtrosGuardados("x=1&y=2"), null);
  assert.equal(filtrosGuardados(`mes=${"9".repeat(2001)}`), null, "texto grande demais e' descartado inteiro");
  assert.equal(filtrosGuardados("mes=3")?.mes, "3");
  // o limite e' do texto inteiro (2000 caracteres), nao so' do valor: com um filtro valido e curto no meio, 2000 ainda vale e 2001 e' descartado
  const comEnchimento = (tamanho: number): string => { const inicio = "mes=5&x="; return inicio + "y".repeat(tamanho - inicio.length); };
  assert.equal(comEnchimento(2000).length, 2000);
  assert.deepEqual(filtrosGuardados(comEnchimento(2000)), { mes: "5" }, "no limite de 2000 caracteres ainda restaura");
  assert.equal(filtrosGuardados(comEnchimento(2001)), null, "um caractere acima do limite descarta o texto inteiro, mesmo com um filtro valido");
});

test("endereco com filtros manda: so' os filtros do Rito contam (a gaveta aberta e valor vazio nao)", () => {
  assert.equal(enderecoTemFiltros(new URLSearchParams("mes=3")), true);
  assert.equal(enderecoTemFiltros(new URLSearchParams("vis=AMBIENTAL")), true);
  assert.equal(enderecoTemFiltros(new URLSearchParams("")), false);
  assert.equal(enderecoTemFiltros(new URLSearchParams("det=9001&detm=ro&ccu=901")), false, "so' a gaveta aberta nao e' filtro");
  assert.equal(enderecoTemFiltros(new URLSearchParams("aba=&mes=")), false, "valor vazio nao conta");
});

test("armazenamento dos filtros: guarda, le e apaga; bloqueado ou com erro, a tela segue sem guardar", () => {
  const a = armazemFalso();
  assert.equal(lerFiltrosGuardados(a), null, "nada guardado ainda");
  guardarFiltros(a, "aba=contratos&mes=9");
  assert.equal(a.dados.get(CHAVE_DOS_FILTROS_SALVOS), "aba=contratos&mes=9");
  assert.deepEqual(lerFiltrosGuardados(a), { aba: "contratos", mes: "9" });
  guardarFiltros(a, "");
  assert.equal(a.dados.has(CHAVE_DOS_FILTROS_SALVOS), false, "texto vazio apaga o que estava guardado");
  assert.equal(lerFiltrosGuardados(a), null);
  assert.equal(lerFiltrosGuardados(armazemFalso({ [CHAVE_DOS_FILTROS_SALVOS]: "lixo sem chave" })), null, "lixo guardado nao restaura nada");
  // armazenamento bloqueado (navegacao privada, politica da empresa): nenhum erro e nenhum filtro
  assert.equal(lerFiltrosGuardados(null), null);
  guardarFiltros(null, "aba=contratos");
  assert.equal(lerFiltrosGuardados(armazemBloqueado), null);
  guardarFiltros(armazemBloqueado, "aba=contratos");
  guardarFiltros(armazemBloqueado, "");
});

test("filtros guardados valem o mesmo que o endereco: ler o texto guardado da os mesmos filtros de calculo", () => {
  const ctx = { temCompetencia: true, podePessoal: true };
  for (const t of ["", "vis=ENGENHARIA", "rec=bruta&tipo=proprio&base=competencia", "pes=0&imp=0&rad=0&junto=0", "cli=Cliente%20Alfa&vis=AMBIENTAL&aba=adm&mes=6&det=9001"]) {
    const p = new URLSearchParams(t);
    assert.deepEqual(lerFiltros(new URLSearchParams(filtrosParaGuardar(p)), ctx), lerFiltros(p, ctx), t);
  }
});

// ------------------------------------------------------------------------------------------------ o que mudou de um mes para o outro (variacao.ts)

const umPeriodo = (p: PeriodoDaVariacao | null): PeriodoDaVariacao => {
  assert.ok(p, "o periodo existe");
  return p;
};
const P_FEV = umPeriodo(periodoDoMes(MESES, "2026-02", "anterior", "")); // fevereiro contra janeiro
const P_MAR = umPeriodo(periodoDoMes(MESES, "2026-03", "anterior", "2026-03")); // marco (em andamento) contra fevereiro
const P_ACUM = umPeriodo(periodoAcumulado(MESES, "2026-03")); // janeiro a marco, sem comparacao

test("mes anterior: janeiro volta para dezembro do ano anterior; texto fora do formato aaaa-mm nao tem mes anterior", () => {
  assert.equal(mesAnteriorDe("2026-03"), "2026-02");
  assert.equal(mesAnteriorDe("2026-12"), "2026-11");
  assert.equal(mesAnteriorDe("2026-10"), "2026-09");
  assert.equal(mesAnteriorDe("2026-01"), "2025-12");
  for (const ruim of ["", "2026", "2026-1", "2026-13", "2026-00", "2026-01-01", "abril", "26-03"]) assert.equal(mesAnteriorDe(ruim), null, ruim);
});

test("periodo de um mes: contra o mes anterior, contra a media dos meses fechados do ano, e o motivo quando nao ha base", () => {
  const M4 = ["2026-01", "2026-02", "2026-03", "2026-04"];
  assert.deepEqual(periodoDoMes(M4, "2026-03", "anterior", "2026-04"), { atual: [2], base: [1], comparador: "anterior", semBase: null });
  assert.deepEqual(periodoDoMes(M4, "2026-04", "media", "2026-04"), { atual: [3], base: [0, 1, 2], comparador: "media", semBase: null });
  assert.deepEqual(periodoDoMes(M4, "2026-04", "media", "2026-03")?.base, [0, 1], "o mes em andamento nunca entra na media");
  assert.equal(periodoDoMes(M4, "2026-09", "anterior", ""), null, "mes que nao esta na base");
  assert.equal(periodoDoMes(M4, "2026-09", "media", ""), null);
  assert.deepEqual(
    periodoDoMes(M4, "2026-01", "anterior", ""),
    { atual: [0], base: null, comparador: "anterior", semBase: "O Senior ainda não tem o mês anterior para comparar." },
    "janeiro: nao ha mes anterior no Senior",
  );
  assert.deepEqual(
    periodoDoMes(["2025-12", "2026-01"], "2026-01", "anterior", ""),
    { atual: [1], base: null, comparador: "anterior", semBase: "O mês anterior é de antes de 2026, quando a competência e o custo de pessoal do Senior ainda não são confiáveis." },
    "dezembro de 2025 existe no Senior, mas nao e' confiavel",
  );
  const semFechado = "Ainda não há mês fechado antes deste no ano para tirar a média.";
  assert.deepEqual(periodoDoMes(M4, "2026-01", "media", ""), { atual: [0], base: null, comparador: "media", semBase: semFechado });
  assert.equal(periodoDoMes(["2026-01", "2026-02"], "2026-02", "media", "2026-01")?.semBase, semFechado, "o unico mes anterior esta em andamento");
  assert.deepEqual(periodoDoMes(["2025-11", "2025-12", "2026-01", "2026-02"], "2026-02", "media", "")?.base, [2], "a media nao pega meses de outro ano");
  assert.equal(periodoDoMes(["2025-01", "2025-02"], "2025-02", "media", "")?.base, null, "antes de 2026 nao ha comparacao confiavel");
  assert.equal(periodoDoMes(["2025-01", "2025-02"], "2025-02", "anterior", "")?.base, null);
});

test("periodo acumulado: de janeiro ate o mes de referencia, so' do ano dele e so' dos meses que existem; sem comparacao", () => {
  assert.deepEqual(periodoAcumulado(MESES, "2026-02"), { atual: [0, 1], base: null, comparador: null, semBase: null });
  assert.deepEqual(periodoAcumulado(["2025-12", "2026-01", "2026-02", "2027-01"], "2026-02")?.atual, [1, 2], "so' os meses do ano");
  assert.deepEqual(periodoAcumulado(["2026-01", "2026-03"], "2026-03")?.atual, [0, 1], "mes que falta na base nao entra");
  assert.equal(periodoAcumulado(["2026-01"], "2027-03"), null);
});

test("ajustar centavos: a soma dos arredondados e' o arredondamento da soma (o maior resto leva o centavo que sobra)", () => {
  assert.deepEqual(ajustarCentavos([]), { centavos: [], total: 0 });
  assert.deepEqual(ajustarCentavos([0.1, 0.2, 0.3]), { centavos: [10, 20, 30], total: 60 }, "0,1 + 0,2 + 0,3 nao vira 0,60000000001");
  assert.deepEqual(ajustarCentavos([1 / 3, 1 / 3, 1 / 3]), { centavos: [34, 33, 33], total: 100 }, "empate de resto: o primeiro leva");
  assert.deepEqual(ajustarCentavos([100.333, 200.667, 50.333]), { centavos: [10033, 20067, 5033], total: 35133 }, "o maior resto (200,667) leva o centavo");
  assert.deepEqual(ajustarCentavos([0.005, 0.005]), { centavos: [1, 0], total: 1 });
  assert.deepEqual(ajustarCentavos([-1 / 3, -1 / 3, -1 / 3]), { centavos: [-33, -33, -34], total: -100 }, "negativos tambem fecham");
  // propriedade, com sorteio fixo: qualquer lista, positiva ou negativa, com fracao de centavo, fecha com o total e cada item fica a menos de 1 centavo do valor
  let semente = 12345;
  const sorteio = (): number => {
    semente = (semente * 48271) % 2147483647;
    return semente / 2147483647;
  };
  for (let rodada = 0; rodada < 300; rodada++) {
    const n = 1 + Math.floor(sorteio() * 12);
    const valores = Array.from({ length: n }, () => Math.round((sorteio() - 0.4) * 2_000_000) / 400);
    const r = ajustarCentavos(valores);
    assert.equal(r.total, Math.round(valores.reduce((s, v) => s + v, 0) * 100), `rodada ${rodada}: o total e' a soma arredondada`);
    assert.equal(r.centavos.reduce((s, c) => s + c, 0), r.total, `rodada ${rodada}: a soma dos centavos e' o total`);
    valores.forEach((v, i) => assert.ok(Math.abs((r.centavos[i] ?? 0) - v * 100) < 1 + 1e-6, `rodada ${rodada}, item ${i}`));
  }
});

test("lista por centro: faturamento, custo e custo do ADM; cada lista fecha com o total e centro sem movimento fica de fora", () => {
  const contratos = [ENG, AMB, SEM, PARADO];
  // marco contra fevereiro, receita liquida: ENG 0 contra 1.800; AMB 500 contra 500; SEM e PARADO sem movimento nos dois meses
  const fat = listaPorCentro(contratos, P_MAR, LIQ, "faturamento");
  assert.deepEqual(fat.itens.map((i) => [i.id, i.atual, i.base, i.delta, i.pct]), [["901", 0, 1800, -1800, -1], ["902", 500, 500, 0, 0]]);
  assert.deepEqual(fat.total, { atual: 500, base: 2300, delta: -1800, pct: (500 - 2300) / 2300 });
  // custo = custos + impostos + pessoal do centro
  const custo = listaPorCentro(contratos, P_MAR, LIQ, "custo");
  assert.deepEqual(custo.itens.map((i) => [i.id, i.atual, i.base]), [["901", 0, 900], ["902", 150, 150]]);
  assert.deepEqual([custo.total.atual, custo.total.base, custo.total.delta], [150, 1050, -900]);
  // ADM: o custo depois da receita lancada no centro
  const adm = listaPorCentro([ADM, ADM_ENG], P_MAR, LIQ, "custoLiquido");
  assert.deepEqual(adm.itens.map((i) => [i.id, i.sub, i.atual, i.base]), [["904", "Núcleo administrativo", 50, 50], ["102295", "Núcleo administrativo", 10, 10]]);
  assert.deepEqual(adm.total, { atual: 60, base: 60, delta: 0, pct: 0 });
  // acumulado de janeiro a marco: so' a composicao, sem base
  const acum = listaPorCentro([ENG, AMB, SEM], P_ACUM, LIQ, "faturamento");
  assert.deepEqual(acum.itens.map((i) => [i.id, i.atual, i.base, i.delta, i.pct]), [["901", 2700, null, null, null], ["902", 1500, null, null, null], ["903", 100, null, null, null]]);
  assert.deepEqual(acum.total, { atual: 4300, base: null, delta: null, pct: null });
});

test("lista por centro contra a media do ano: a base tem fracao de centavo e a lista fecha com o total ao centavo", () => {
  const M4 = ["2026-01", "2026-02", "2026-03", "2026-04"];
  const so = (cod: string, receita: number[]): LinhaDoResultado => linha(ficha(cod, "CONTRATO", "ENGENHARIA"), { receita, custo: [0, 0, 0, 0], pessoal: null });
  const centros = [so("911", [100, 100, 101, 300]), so("912", [200, 201, 201, 400]), so("913", [50, 50, 51, 10])];
  const r = listaPorCentro(centros, umPeriodo(periodoDoMes(M4, "2026-04", "media", "2026-04")), LIQ, "faturamento");
  assert.deepEqual(r.itens.map((i) => i.base), [100.33, 200.67, 50.33], "a media de cada contrato tem fracao de centavo; o que sobra vai para o maior resto");
  assert.deepEqual(r.itens.map((i) => i.delta), [199.67, 199.33, -40.33]);
  assert.deepEqual(r.total, { atual: 710, base: 351.33, delta: 358.67, pct: (710 - 351.33) / 351.33 });
  const centavos = (xs: number[]): number => xs.reduce((s, x) => s + Math.round(x * 100), 0);
  assert.equal(centavos(r.itens.map((i) => i.atual)), Math.round(r.total.atual * 100));
  assert.equal(centavos(r.itens.map((i) => i.base ?? 0)), Math.round((r.total.base ?? 0) * 100));
  assert.equal(centavos(r.itens.map((i) => i.delta ?? 0)), Math.round((r.total.delta ?? 0) * 100));
});

test("lista por area: Engenharia, Ambiental e os contratos sem area no cadastro, na ordem em que aparecem", () => {
  const r = listaPorArea([ENG, AMB, SEM], P_ACUM, LIQ);
  assert.deepEqual(r.itens.map((i) => [i.id, i.rotulo, i.atual]), [["ENGENHARIA", "Engenharia", 2700], ["AMBIENTAL", "Ambiental", 1500], ["SEM_AREA", "Sem área no cadastro", 100]]);
  assert.equal(r.total.atual, 4300);
  const mar = listaPorArea([ENG, AMB, SEM], P_MAR, LIQ);
  assert.deepEqual(mar.itens.map((i) => [i.id, i.atual, i.base]), [["ENGENHARIA", 0, 1800], ["AMBIENTAL", 500, 500]], "area sem movimento nos dois meses fica de fora");
  assert.deepEqual([mar.total.atual, mar.total.base], [500, 2300]);
});

// Custo por conta do Senior (dados inventados): o imposto da empresa, o pessoal e o que o Senior nao detalha entram em linhas proprias, e a soma sempre fecha com o custo dos centros
const valorDoMes = (competencia: string, valor: number) => ({ competencia: `${competencia}-01T00:00:00.000Z`, valor });
const contaDoSenior = (contaFinanceira: string, codigo: number | null, grupoCodigo: string, grupoNome: string, valores: number[], reembolsavel = false): ContaDoContrato => ({
  contaFinanceira, codigo, grupoCodigo, grupoNome, reembolsavel, total: valores.reduce((s, v) => s + v, 0), meses: valores.map((v, i) => valorDoMes(MESES[i] ?? "", v)),
});
const custoDoCentro = (codccu: string, contas: ContaDoContrato[]): ContratoCusto => ({
  codccu, contrato: `CT ${codccu}`, nome: `CCU ${codccu}`, teamId: null, teamName: null, projectName: null, totalGeral: 0, ultimaCompetencia: null, contas,
});
const ENG_I: LinhaDoResultado = { ...ENG, impostos: [20, 40, 0] }; // 901 com 20 e 40 de imposto da empresa dentro do custo
const C901 = custoDoCentro("901", [
  contaDoSenior("Aço estrutural", 9001, "G1", "Materiais", [150, 300, 0]),
  contaDoSenior("PIS", 165, "G9", "Impostos e taxas", [20, 40, 0]),
  contaDoSenior("Combustível", 9002, "G2", "Operação", [50, 100, 0], true),
]);
const C902 = custoDoCentro("902", [
  contaDoSenior("Aço estrutural", 9001, "G1", "Materiais", [60, 60, 60]),
  contaDoSenior("Hospedagem", 9003, "G2", "Operação", [20, 20, 20]),
  contaDoSenior("Vale transporte", 9004, "G3", "Pessoal", [10, 10, 10]),
]);
const CUSTOS = [C901, C902];
const porId = <T extends { id: string }>(xs: ReadonlyArray<T>, id: string): T => {
  const x = xs.find((i) => i.id === id);
  assert.ok(x, `item ${id}`);
  return x;
};

test("custo por conta: contas do Senior, imposto da empresa, pessoal e o que nao tem conta fecham com o custo dos centros ao centavo", () => {
  const contas = contasDoEscopo([ENG_I, AMB], CUSTOS, MESES, "todos", LIQ, P_FEV);
  assert.deepEqual([...contas.map((c) => c.id)].sort(), ["cod:9001", "cod:9002", "cod:9003", "cod:9004", ID_IMPOSTOS, ID_PESSOAL, ID_RESIDUO].sort());
  const r = listaPorConta(contas);
  const linhaDe = (id: string) => { const x = porId(r.itens, id); return [x.atual, x.base, x.delta]; };
  assert.deepEqual(linhaDe("cod:9001"), [360, 210, 150], "aco: 300 + 60 contra 150 + 60");
  assert.deepEqual(linhaDe("cod:9002"), [100, 50, 50]);
  assert.deepEqual(linhaDe("cod:9003"), [20, 20, 0]);
  assert.deepEqual(linhaDe("cod:9004"), [10, 10, 0]);
  assert.deepEqual(linhaDe(ID_IMPOSTOS), [40, 20, 20], "o PIS lancado como conta sai do detalhe: o imposto da empresa e' a linha propria");
  assert.deepEqual(linhaDe(ID_PESSOAL), [450, 250, 200]);
  assert.deepEqual(linhaDe(ID_RESIDUO), [70, 90, -20], "o que o Senior nao detalha por conta: o custo menos o imposto menos as contas");
  assert.deepEqual([r.total.atual, r.total.base, r.total.delta], [1050, 650, 400], "o custo mais o pessoal dos dois centros");
  assert.equal(r.itens.reduce((s, i) => s + Math.round(i.atual * 100), 0), 105000);
  assert.equal(r.itens.reduce((s, i) => s + Math.round((i.base ?? 0) * 100), 0), 65000);
  assert.equal(porId(r.itens, "cod:9001").sub, "Materiais");
  assert.equal(porId(r.itens, "cod:9004").sub, "Pessoal · contas a pagar (fora da folha)", "o grupo Pessoal das contas a pagar nao e' a folha");
  // por tipo de custo (o grupo do plano financeiro do Senior)
  const t = listaPorTipo(contas);
  assert.deepEqual(t.itens.map((i) => [i.id, i.rotulo, i.atual, i.base]), [
    ["grupo:G1", "Materiais", 360, 210],
    ["grupo:G2", "Operação", 120, 70],
    ["grupo:pseudo:impostos", "Impostos (contratos e empresa)", 40, 20],
    ["grupo:pseudo:pessoal", "Custo de pessoal", 450, 250],
    ["grupo:pseudo:residuo", "Outros custos sem conta no Senior", 70, 90],
    ["grupo:G3", "Pessoal · contas a pagar (fora da folha)", 10, 10],
  ]);
  assert.deepEqual([t.total.atual, t.total.base], [1050, 650]);
  // de onde veio o aumento de uma conta: os centros
  const aco = centrosDaConta(contas, "cod:9001");
  assert.deepEqual(aco.itens.map((i) => [i.id, i.rotulo, i.atual, i.base, i.delta]), [["901", "CCU 901", 300, 150, 150], ["902", "CCU 902", 60, 60, 0]]);
  assert.deepEqual([aco.total.atual, aco.total.base, aco.total.delta], [360, 210, 150]);
  assert.deepEqual(centrosDaConta(contas, "cod:nao-existe"), { itens: [], total: { atual: 0, base: null, delta: null, pct: null } });
});

test("custo por conta: o total e' sempre o custo mais o pessoal dos centros, qualquer que seja o tipo de custo; no acumulado nao ha base", () => {
  for (const tipo of ["todos", "proprio", "reembolsavel"] as const) {
    const total = listaPorConta(contasDoEscopo([ENG_I, AMB], CUSTOS, MESES, tipo, LIQ, P_FEV)).total;
    assert.deepEqual([total.atual, total.base], [1050, 650], `tipo ${tipo}`);
  }
  const acum = listaPorConta(contasDoEscopo([ENG_I, AMB], CUSTOS, MESES, "todos", LIQ, P_ACUM));
  assert.equal(acum.total.atual, 1850, "janeiro a marco: (300 + 200) + (500 + 400) dos contratos 901 e 150 por mes do 902");
  assert.equal(acum.total.base, null);
  assert.ok(acum.itens.every((i) => i.base === null && i.delta === null && i.pct === null), "o acumulado e' so' composicao");
  assert.equal(acum.itens.reduce((s, i) => s + Math.round(i.atual * 100), 0), 185000);
});

test("custo por conta: o centro 210+230 junta as contas dos dois centros", () => {
  const junto = linha(ficha("210+230", "CONTRATO", "ENGENHARIA"), { receita: [0, 0, 0], custo: [100, 100, 100], pessoal: [0, 0, 0] });
  const c210 = custoDoCentro("210", [contaDoSenior("Aço estrutural", 9001, "G1", "Materiais", [30, 30, 30])]);
  const c230 = custoDoCentro("230", [contaDoSenior("Aço estrutural", 9001, "G1", "Materiais", [20, 20, 20])]);
  const r = listaPorConta(contasDoEscopo([junto], [c210, c230], MESES, "todos", LIQ, P_FEV));
  assert.deepEqual(r.itens.map((i) => [i.id, i.atual, i.base]), [["cod:9001", 50, 50], [ID_RESIDUO, 50, 50]]);
  assert.deepEqual([r.total.atual, r.total.base], [100, 100]);
});

test("da receita ao resultado: cada natureza com o sinal da DRE e a soma e' o resultado operacional (ou o lucro, com o custo ADM)", () => {
  const ro = listaDaNatureza([ENG_I, AMB], null, P_FEV, LIQ);
  assert.deepEqual(ro.itens.map((i) => i.rotulo), ["Faturamento (receita líquida)", `(${MENOS}) Custos de fornecedores e da operação`, `(${MENOS}) Impostos dos contratos`, `(${MENOS}) Custo de pessoal`]);
  assert.deepEqual(ro.itens.map((i) => [i.atual, i.base, i.delta]), [[2300, 1400, 900], [-560, -380, -180], [-40, -20, -20], [-450, -250, -200]]);
  assert.deepEqual([ro.total.atual, ro.total.base, ro.total.delta], [1250, 750, 500]);
  const lucro = listaDaNatureza([ENG_I, AMB], [ADM, ADM_ENG], P_FEV, LIQ);
  assert.equal(porId(lucro.itens, "natureza:pessoal").rotulo, `(${MENOS}) Custo de pessoal dos contratos`);
  const admItem = porId(lucro.itens, "natureza:adm");
  assert.deepEqual([admItem.rotulo, admItem.atual, admItem.base], [`(${MENOS}) Custo ADM`, -60, -60]);
  assert.deepEqual([lucro.total.atual, lucro.total.base], [1190, 690]);
  const bruta = listaDaNatureza([ENG_I, AMB], null, P_FEV, BRUTA);
  assert.equal(porId(bruta.itens, "natureza:faturamento").rotulo, "Faturamento (receita bruta)");
  assert.equal(bruta.total.atual, 1450, "pela receita bruta: 2.500 - 560 - 40 - 450");
  const semFolha = listaDaNatureza([ENG_I, AMB], null, P_FEV, { liquida: true, comPessoal: false });
  assert.equal(semFolha.itens.some((i) => i.id === "natureza:pessoal"), false, "sem acesso ao pessoal nao ha linha de pessoal");
  assert.equal(semFolha.total.atual, 1700, "2.300 - 560 - 40");
});

test("margem: a variacao se decompoe por contrato e a soma das contribuicoes e' a variacao da margem", () => {
  const m = listaDeMargem([ENG_I, AMB, SEM], P_FEV, LIQ);
  assert.equal(m.semMargem, null);
  assert.deepEqual([m.faturamento.atual, m.faturamento.base, m.resultado.atual, m.resultado.base], [2300, 1500, 1250, 840]);
  assert.equal(m.atual, 1250 / 2300);
  assert.equal(m.base, 840 / 1500);
  assert.equal(m.delta, 1250 / 2300 - 840 / 1500);
  assert.deepEqual(m.itens.map((i) => [i.id, i.faturamento, i.resultado, i.margem]), [["901", 1800, 900, 0.5], ["902", 500, 350, 0.7]], "contrato sem faturamento nem resultado no periodo fica de fora");
  const soma = m.itens.reduce((s, i) => s + (i.contribuicao ?? 0), 0);
  assert.ok(Math.abs(soma - (m.delta ?? Number.NaN)) < 1e-12, "a conta e' exata: a soma das contribuicoes e' a variacao da margem");
  // sem faturamento no periodo nao existe margem
  const semFat = listaDeMargem([SEM], P_MAR, LIQ);
  assert.equal(semFat.atual, null);
  assert.equal(semFat.semMargem, "Não há faturamento no período: a margem não existe.");
  assert.deepEqual(semFat.itens, []);
  // sem faturamento na base nao existe a variacao
  const semBase = listaDeMargem([ENG_I], { atual: [1], base: [2], comparador: "anterior", semBase: null }, LIQ);
  assert.equal(semBase.semMargem, "Não há faturamento na base de comparação: a variação da margem não existe.");
  assert.equal(semBase.delta, null);
  assert.deepEqual(semBase.itens.map((i) => i.contribuicao), [null]);
  // acumulado: so' a margem, sem decomposicao
  const acum = listaDeMargem([ENG_I, AMB], P_ACUM, LIQ);
  assert.equal(acum.semMargem, null);
  assert.equal(acum.delta, null);
  assert.deepEqual(acum.itens.map((i) => i.contribuicao), [null, null]);
});

test("altas e quedas, por impacto e por valor: ordem do que mais pesou, desempate pelo nome (com acento) e a lista original fica intacta", () => {
  const it = (id: string, rotulo: string, atual: number, delta: number | null): ItemDeVariacao => ({ id, rotulo, sub: null, codccu: null, atual, base: delta === null ? null : atual - delta, delta, pct: null });
  const itens = [it("a", "Beta", 500, 100), it("b", "Alfa", 400, 100), it("c", "Gama", 100, -300), it("d", "Delta", 900, -50), it("e", "Épsilon", 10, 0.004), it("f", "Zeta", 20, null), it("g", "Ávila", 50, 100)];
  const { altas, quedas } = altasEQuedas(itens);
  assert.deepEqual(altas.map((i) => i.rotulo), ["Alfa", "Ávila", "Beta"], "maior alta primeiro; empate de 100 pelo nome, e Ávila vem entre Alfa e Beta");
  assert.deepEqual(quedas.map((i) => i.rotulo), ["Gama", "Delta"], "maior queda primeiro; variacao menor que 1 centavo e sem base ficam de fora");
  assert.deepEqual(porImpacto(itens).map((i) => i.rotulo), ["Gama", "Alfa", "Ávila", "Beta", "Delta", "Épsilon", "Zeta"], "pelo modulo da variacao; sem variacao por ultimo");
  assert.deepEqual(porValor(itens).map((i) => i.rotulo), ["Delta", "Beta", "Alfa", "Gama", "Ávila", "Zeta", "Épsilon"], "pelo valor no periodo");
  assert.deepEqual(itens.map((i) => i.id), ["a", "b", "c", "d", "e", "f", "g"], "ordenar nao mexe na lista original");
});

const CONTRATOS_X = [ENG_I, AMB];
const ADMS_X = [ADM, ADM_ENG];
const explicacao = (metrica: MetricaId, extra: Partial<EntradaDeExplicacao> = {}): Explicacao | null =>
  explicar({ metrica, contratos: CONTRATOS_X, adm: ADMS_X, custos: CUSTOS, meses: MESES, tipo: "todos", opcoes: LIQ, periodo: P_FEV, ...extra });
const dimensao = (ex: Explicacao, id: DimensaoDaExplicacao["id"]): DimensaoDaExplicacao => {
  const d = ex.dimensoes.find((x) => x.id === id);
  assert.ok(d, `dimensao ${id}`);
  return d;
};

test("explicar o resultado operacional: por contrato e da receita ao resultado, as duas fecham com o numero da tela", () => {
  const ex = explicacao("ro", { adm: null });
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.base, ex.delta, ex.pct, ex.sentido, ex.semBase], [1250, 750, 500, 500 / 750, "maior", null]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.rotulo, d.fecha]), [["contrato", "Por contrato", true], ["natureza", "Da receita ao resultado", true]]);
  assert.deepEqual(dimensao(ex, "contrato").lista.itens.map((i) => [i.id, i.atual, i.base]), [["901", 900, 400], ["902", 350, 350]]);
  assert.equal(explicacao("ro", { contratos: [] }), null);
});

test("explicar o faturamento: por contrato e, com mais de uma area, por area", () => {
  const ex = explicacao("fat");
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.base], [2300, 1400]);
  assert.deepEqual(ex.dimensoes.map((d) => d.id), ["contrato", "area"]);
  const umaArea = explicacao("fat", { contratos: [ENG_I] });
  assert.ok(umaArea);
  assert.deepEqual(umaArea.dimensoes.map((d) => d.id), ["contrato"], "com uma area so' a abertura por area nao diz nada");
  assert.equal(explicacao("fat", { contratos: [] }), null);
});

test("explicar o lucro: da receita ao lucro (com o custo ADM) e por centro, contratos e nucleos ADM; sem centros ADM nao ha lucro", () => {
  const ex = explicacao("lucro");
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.base, ex.delta], [1190, 690, 500]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.fecha]), [["natureza", true], ["centro", true]]);
  assert.deepEqual(dimensao(ex, "centro").lista.itens.map((i) => [i.id, i.atual, i.base]), [["901", 900, 400], ["902", 350, 350], ["904", -50, -50], ["102295", -10, -10]]);
  assert.equal(explicacao("lucro", { adm: null }), null, "area e cliente nao tem lucro");
  assert.equal(explicacao("lucro", { adm: [] }), null);
  assert.equal(explicacao("lucro", { contratos: [] }), null);
});

test("explicar o custo ADM: por nucleo, por tipo de custo e por conta; quanto menos, melhor", () => {
  const ex = explicacao("adm");
  assert.ok(ex);
  assert.equal(ex.sentido, "menor");
  assert.deepEqual([ex.atual, ex.base, ex.delta], [60, 60, 0]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.fecha]), [["nucleo", true], ["tipo", true], ["conta", true]]);
  assert.deepEqual(dimensao(ex, "tipo").lista.itens.map((i) => [i.rotulo, i.atual]), [["Custo de pessoal", 25], ["Outros custos sem conta no Senior", 35]]);
  assert.equal(explicacao("adm", { adm: null }), null);
  assert.equal(explicacao("adm", { adm: [] }), null);
});

test("explicar o custo total: por centro, por tipo e por conta (contratos e ADM juntos); sem ADM e' por contrato e so' com ADM e' por nucleo", () => {
  const ex = explicacao("custo");
  assert.ok(ex);
  assert.equal(ex.sentido, "menor");
  assert.deepEqual([ex.atual, ex.base, ex.delta], [1110, 710, 400]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.rotulo, d.fecha]), [["centro", "Por centro (contratos e núcleos ADM)", true], ["tipo", "Por tipo de custo", true], ["conta", "Por conta", true]]);
  const semAdm = explicacao("custo", { adm: null });
  assert.ok(semAdm);
  assert.equal(dimensao(semAdm, "centro").rotulo, "Por contrato");
  const soAdm = explicacao("custo", { contratos: [] });
  assert.ok(soAdm);
  assert.equal(dimensao(soAdm, "centro").rotulo, "Por núcleo");
  assert.equal(explicacao("custo", { contratos: [], adm: null }), null);
});

test("explicar a margem: percentual, a decomposicao por contrato e, abaixo, de que e' feito o resultado (da receita ao resultado, que fecha com ele)", () => {
  const ex = explicacao("margem", { adm: null });
  assert.ok(ex);
  assert.equal(ex.formato, "percentual");
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.rotulo, d.fecha]), [["natureza", "Da receita ao resultado", true]], "a margem e' o resultado dividido pelo faturamento: abre-se o resultado");
  assert.deepEqual([dimensao(ex, "natureza").lista.total.atual, dimensao(ex, "natureza").lista.total.base], [1250, 750], "o resultado operacional do periodo e o do mes anterior, os numeros que a razao divide");
  assert.equal(ex.pct, null);
  assert.equal(ex.atual, 1250 / 2300);
  assert.equal(ex.base, 750 / 1400);
  assert.ok(ex.margem);
  assert.equal(ex.margem.itens.length, 2);
  assert.equal(explicacao("margem", { contratos: [] }), null);
});

test("explicar sem mes anterior (janeiro): o numero aparece, a base e a variacao ficam vazias e o motivo vai junto", () => {
  const jan = umPeriodo(periodoDoMes(MESES, "2026-01", "anterior", ""));
  const ex = explicacao("ro", { adm: null, periodo: jan });
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.base, ex.delta, ex.pct], [750, null, null, null]);
  assert.equal(ex.semBase, "O Senior ainda não tem o mês anterior para comparar.");
  assert.ok(ex.dimensoes.every((d) => d.fecha && d.lista.itens.every((i) => i.base === null && i.delta === null)));
});

test("explicar o acumulado do ano: so' a composicao e fecha com o acumulado", () => {
  const ex = explicacao("ro", { adm: null, periodo: P_ACUM });
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.base, ex.delta, ex.semBase], [2350, null, null, null], "ENG 400 + 900 + 0 e AMB 350 por mes");
  assert.ok(ex.dimensoes.every((d) => d.fecha));
});

test("explicar: toda abertura fecha com o numero da tela, em qualquer metrica, periodo, receita, pessoal e tipo de custo", () => {
  const periodos: PeriodoDaVariacao[] = [P_FEV, P_MAR, P_ACUM, umPeriodo(periodoDoMes(MESES, "2026-03", "media", ""))];
  const opcoes: Opcoes[] = [LIQ, BRUTA, { liquida: true, comPessoal: false }, { liquida: false, comPessoal: false }];
  const metricas: MetricaId[] = ["fat", "ro", "lucro", "adm", "custo"];
  let conferidas = 0;
  for (const periodo of periodos) {
    for (const o of opcoes) {
      for (const tipo of ["todos", "proprio", "reembolsavel"] as const) {
        for (const m of metricas) {
          const ex = explicacao(m, { periodo, opcoes: o, tipo });
          assert.ok(ex, `${m} existe`);
          for (const d of ex.dimensoes) {
            assert.ok(d.fecha, `${m} / ${d.id} / ${o.liquida ? "liquida" : "bruta"}${o.comPessoal ? "" : " sem pessoal"} / ${tipo}: a soma da abertura e' o numero`);
            conferidas++;
          }
        }
      }
    }
  }
  assert.equal(conferidas, 576, "12 aberturas por combinacao: 4 periodos x 4 formas de receita e pessoal x 3 tipos de custo");
});

// ------------------------------------------------------------------------------------------------ leitura executiva do mes (leitura.ts)

const nb = (s: string): string => s.replace(/ /g, "\u00A0"); // "R$ 220 mil" como o Rito escreve: sem quebra de linha entre o simbolo, o numero e a unidade
const neg = (s: string): string => MENOS + nb(s);
const pos = (s: string): string => `+${nb(s)}`;
const R = (mes: number, acumulado: number, media: number | null, mesAnterior: number | null): ResumoDoNumero => ({ mes, acumulado, media, mesAnterior });
const contratoDoRito = (codccu: string, nome: string, acumulado: number, baseAcumulada = 0): ContratoDoRito => ({
  codccu, nome, cliente: null, area: null, resultado: [], base: [], acumulado, baseAcumulada, margem: margemDe(acumulado, baseAcumulada),
});
const itemV = (rotulo: string, atual: number, base: number): ItemDeVariacao => ({
  id: rotulo, rotulo, sub: null, codccu: null, atual, base, delta: Math.round((atual - base) * 100) / 100, pct: variacaoPct(atual, base),
});
const listaDe = (itens: ItemDeVariacao[]): Lista => {
  const atual = itens.reduce((s, i) => s + i.atual, 0);
  const base = itens.reduce((s, i) => s + (i.base ?? 0), 0);
  return { itens, total: { atual, base, delta: atual - base, pct: variacaoPct(atual, base) } };
};
const explicacaoDe = (metrica: MetricaId, dims: ReadonlyArray<readonly [DimensaoDaExplicacao["id"], ItemDeVariacao[]]>): Explicacao => {
  const sentido = metrica === "custo" ? "menor" : "maior";
  const t = listaDe(dims[0]?.[1] ?? []).total;
  return {
    metrica, formato: "moeda", sentido, atual: t.atual, base: t.base, delta: t.delta, pct: t.pct, semBase: null, margem: null,
    dimensoes: dims.map(([id, itens]) => ({ id, rotulo: id, sentido, lista: listaDe(itens), fecha: true })),
  };
};
const BASE_LEITURA: EntradaDaLeitura = {
  mesChave: "2026-03", emAndamento: false, semPessoal: false, semFolhaNoMes: false, empresa: true, recorte: null,
  fat: R(1_000_000, 2_500_000, 833_333.33, 800_000),
  ro: R(300_000, 700_000, 233_333.33, 250_000),
  adm: R(80_000, 200_000, 66_666.67, 60_000),
  lucro: R(220_000, 500_000, 166_666.67, 190_000),
  margem: { mes: 0.3, acumulada: 0.28 },
  contratos: [], variacao: { ro: null, lucro: null, custo: null }, rotuloCentro: "contrato",
};
const leitura = (extra: Partial<EntradaDaLeitura> = {}): Leitura[] => lerOMes({ ...BASE_LEITURA, ...extra });
const daLeitura = (ls: ReadonlyArray<Leitura>, id: Leitura["id"]): Leitura | undefined => ls.find((l) => l.id === id);
const respostaDe = (ls: ReadonlyArray<Leitura>, id: Leitura["id"]): string => daLeitura(ls, id)?.resposta ?? `(sem ${id})`;

const ITENS_LUCRO: ItemDeVariacao[] = [
  itemV("Faturamento (receita líquida)", 1_000_000, 800_000),
  itemV(`(${MENOS}) Custos de fornecedores e da operação`, -450_000, -350_000),
  itemV(`(${MENOS}) Impostos dos contratos`, -50_000, -40_000),
  itemV(`(${MENOS}) Custo de pessoal dos contratos`, -200_000, -160_000),
  itemV(`(${MENOS}) Custo ADM`, -80_000, -60_000),
];
const CONTAS_SOBE = [itemV("Aço estrutural", 200_000, 150_000), itemV("Combustível", 65_000, 40_000), itemV("Hospedagem", 15_000, 20_000)];
const CENTROS_SOBE = [itemV("Contrato Alfa", 140_000, 80_000), itemV("Contrato Beta", 90_000, 75_000), itemV("Contrato Gama", 50_000, 55_000)];
const CUSTO_SOBE = explicacaoDe("custo", [["centro", CENTROS_SOBE], ["conta", CONTAS_SOBE]]);

test("leitura do mes (empresa): lucro, resultado, margem e media do ano, com o destino da gaveta", () => {
  const l = leitura();
  assert.deepEqual(l.map((x) => x.id), ["mes", "adm"], "sem contratos e sem mes anterior para comparar so' ha o mes e o ADM");
  const mes = daLeitura(l, "mes");
  assert.ok(mes);
  assert.equal(mes.pergunta, "Como foi março de 2026?");
  assert.equal(
    mes.resposta,
    `O lucro foi ${nb("R$ 220 mil")} e o resultado operacional ${nb("R$ 300 mil")}, com margem operacional de 30,0%. Contra a média mensal do ano até março, o lucro ficou ${nb("R$ 53 mil")} acima dela (+32,0%).`,
  );
  assert.equal(mes.tom, "neutro");
  assert.deepEqual(mes.destino, { tipo: "gaveta", metrica: "lucro", acumulado: false });
  assert.equal(mes.rotuloDoDestino, "Ver de onde vem");
});

test("leitura do mes (area ou cliente): o resultado operacional do recorte, sem lucro e sem custo ADM", () => {
  const l = leitura({ empresa: false, recorte: "da área Engenharia", adm: null, lucro: null });
  assert.deepEqual(l.map((x) => x.id), ["mes"]);
  assert.equal(
    respostaDe(l, "mes"),
    `O resultado operacional da área Engenharia foi ${nb("R$ 300 mil")}, com margem operacional de 30,0%. Contra a média mensal do ano até março, o resultado ficou ${nb("R$ 67 mil")} acima dela (+28,6%).`,
  );
  assert.deepEqual(daLeitura(l, "mes")?.destino, { tipo: "gaveta", metrica: "ro", acumulado: false });
  assert.ok(respostaDe(leitura({ empresa: false, adm: null, lucro: null }), "mes").startsWith(`O resultado operacional foi ${nb("R$ 300 mil")}`), "sem recorte nao sobra espaco no texto");
});

test("leitura do mes: a comparacao com a media do ano so' aparece quando a media tem mais de um mes", () => {
  const janeiro = leitura({ mesChave: "2026-01", ro: R(300_000, 300_000, 300_000, null), lucro: R(220_000, 220_000, 220_000, null) });
  assert.equal(daLeitura(janeiro, "mes")?.pergunta, "Como foi janeiro de 2026?");
  assert.ok(!respostaDe(janeiro, "mes").includes("Contra a média"), "em janeiro a media e' o proprio mes");
  assert.ok(!respostaDe(leitura({ lucro: R(220_000, 220_000, null, null) }), "mes").includes("Contra a média"), "sem media");
  assert.ok(!respostaDe(leitura({ lucro: R(220_000, 500_000, 166_666.67, null) }), "mes").includes("Contra a média"), "sem o mes anterior com dado");
  assert.ok(respostaDe(leitura({ lucro: R(220_000, 500_000, 220_000.2, 190_000) }), "mes").endsWith("o lucro ficou em linha com ela."), "diferenca menor que R$ 0,50: em linha");
  assert.ok(
    respostaDe(leitura({ margem: { mes: null, acumulada: null } }), "mes").startsWith(`O lucro foi ${nb("R$ 220 mil")} e o resultado operacional ${nb("R$ 300 mil")}. Contra`),
    "sem faturamento nao ha margem, e a frase nao deixa virgula solta",
  );
});

test("leitura: o aviso que muda o sentido do numero vai escrito junto dele (mes em andamento, sem acesso ao pessoal, folha nao carregada)", () => {
  const nota = " Este é o mês em andamento: os custos ainda estão sendo lançados.";
  const semPessoal = " Estes números estão sem o custo de pessoal (sem acesso a ele).";
  const semFolha = " A folha deste mês ainda não foi carregada: o resultado aparece acima do real.";
  const base = respostaDe(leitura(), "mes");
  assert.equal(respostaDe(leitura({ emAndamento: true }), "mes"), base + nota);
  assert.equal(respostaDe(leitura({ semPessoal: true }), "mes"), base + semPessoal);
  assert.equal(respostaDe(leitura({ semFolhaNoMes: true }), "mes"), base + semFolha);
  assert.equal(respostaDe(leitura({ semPessoal: true, semFolhaNoMes: true }), "mes"), base + semPessoal, "sem acesso ao pessoal o aviso da folha nao se aplica");
  assert.equal(respostaDe(leitura({ emAndamento: true, semPessoal: true }), "mes"), base + nota + semPessoal, "os dois avisos juntos, na ordem");
  // o mes em andamento tambem vale para o custo ADM; os avisos da folha ficam so' no mes
  const adm = respostaDe(leitura(), "adm");
  assert.equal(respostaDe(leitura({ emAndamento: true }), "adm"), adm + nota);
  assert.equal(respostaDe(leitura({ semPessoal: true }), "adm"), adm);
});

test("leitura: por que o lucro mudou, com o efeito de cada parte, da que mais pesou para a que menos pesou", () => {
  const lucro = explicacaoDe("lucro", [["natureza", ITENS_LUCRO]]);
  const l = leitura({ variacao: { ro: null, lucro, custo: null } });
  assert.deepEqual(l.map((x) => x.id), ["mes", "variacao", "adm"]);
  const v = daLeitura(l, "variacao");
  assert.ok(v);
  assert.equal(v.pergunta, "Por que o lucro mudou?");
  assert.equal(
    v.resposta,
    `De fevereiro de 2026 para março de 2026, o lucro subiu ${nb("R$ 30 mil")} (15,8%). Efeito de cada parte sobre o lucro: faturamento ${pos("R$ 200 mil")}, custos de fornecedores e da operação ${neg("R$ 100 mil")}, custo de pessoal dos contratos ${neg("R$ 40 mil")}, custo ADM ${neg("R$ 20 mil")} e impostos dos contratos ${neg("R$ 10 mil")}.`,
  );
  assert.deepEqual(v.destino, { tipo: "gaveta", metrica: "lucro", acumulado: false });
  assert.equal(v.rotuloDoDestino, "Ver o que mudou");
  // caiu: o mesmo texto no sentido contrario
  const caiu = explicacaoDe("lucro", [["natureza", ITENS_LUCRO.map((i) => itemV(i.rotulo, i.base ?? 0, i.atual))]]);
  assert.ok(
    respostaDe(leitura({ variacao: { ro: null, lucro: caiu, custo: null } }), "variacao").startsWith(
      `De fevereiro de 2026 para março de 2026, o lucro caiu ${nb("R$ 30 mil")} (13,6%). Efeito de cada parte sobre o lucro: faturamento ${neg("R$ 200 mil")}, custos de fornecedores e da operação ${pos("R$ 100 mil")}`,
    ),
  );
  // igual
  const igual = explicacaoDe("lucro", [["natureza", [itemV("Faturamento (receita líquida)", 1_000, 1_000), itemV(`(${MENOS}) Custo ADM`, -400, -400)]]]);
  assert.equal(respostaDe(leitura({ variacao: { ro: null, lucro: igual, custo: null } }), "variacao"), "O lucro ficou igual ao de fevereiro de 2026.");
  // base zerada: sem percentual
  const semPct = explicacaoDe("lucro", [["natureza", [itemV("Faturamento (receita líquida)", 30_000, 0)]]]);
  assert.equal(
    respostaDe(leitura({ variacao: { ro: null, lucro: semPct, custo: null } }), "variacao"),
    `De fevereiro de 2026 para março de 2026, o lucro subiu ${nb("R$ 30 mil")}. Efeito de cada parte sobre o lucro: faturamento ${pos("R$ 30 mil")}.`,
  );
});

test("leitura: na area ou no cliente a pergunta e' sobre o resultado operacional; sem abertura por natureza ou sem variacao nao ha leitura", () => {
  const roArea = explicacaoDe("ro", [["natureza", [itemV("Faturamento (receita líquida)", 900_000, 700_000), itemV(`(${MENOS}) Custo de pessoal`, -600_000, -500_000)]]]);
  const la = leitura({ empresa: false, recorte: "da área Engenharia", adm: null, lucro: null, variacao: { ro: roArea, lucro: null, custo: null } });
  const va = daLeitura(la, "variacao");
  assert.ok(va);
  assert.equal(va.pergunta, "Por que o resultado operacional da área Engenharia mudou?");
  assert.equal(
    va.resposta,
    `De fevereiro de 2026 para março de 2026, o resultado operacional da área Engenharia subiu ${nb("R$ 100 mil")} (50,0%). Efeito de cada parte sobre o resultado: faturamento ${pos("R$ 200 mil")} e custo de pessoal ${neg("R$ 100 mil")}.`,
  );
  assert.deepEqual(va.destino, { tipo: "gaveta", metrica: "ro", acumulado: false });
  const semNatureza = explicacaoDe("lucro", [["centro", ITENS_LUCRO]]);
  assert.equal(daLeitura(leitura({ variacao: { ro: null, lucro: semNatureza, custo: null } }), "variacao"), undefined, "sem a abertura por natureza");
  const semDelta: Explicacao = { ...explicacaoDe("lucro", [["natureza", ITENS_LUCRO]]), delta: null };
  assert.equal(daLeitura(leitura({ variacao: { ro: null, lucro: semDelta, custo: null } }), "variacao"), undefined, "sem mes anterior para comparar");
  assert.equal(daLeitura(leitura({ variacao: { ro: explicacaoDe("ro", [["natureza", ITENS_LUCRO]]), lucro: null, custo: null } }), "variacao"), undefined, "na empresa a pergunta e' sobre o lucro");
});

test("leitura: o que mais encareceu, a conta e o contrato que mais subiram; quando cai, a maior queda", () => {
  const l = leitura({ variacao: { ro: null, lucro: null, custo: CUSTO_SOBE } });
  const c = daLeitura(l, "custo");
  assert.ok(c);
  assert.equal(c.pergunta, "O que mais encareceu?");
  assert.equal(
    c.resposta,
    `O custo total subiu ${nb("R$ 70 mil")} (33,3%) de fevereiro de 2026 para março de 2026. A conta que mais subiu foi Aço estrutural (${pos("R$ 50 mil")}, de ${nb("R$ 150 mil")} para ${nb("R$ 200 mil")}). O contrato que mais subiu foi Contrato Alfa (${pos("R$ 60 mil")}).`,
  );
  assert.deepEqual(c.destino, { tipo: "gaveta", metrica: "custo", acumulado: false });
  assert.equal(c.rotuloDoDestino, "Ver contas e contratos");
  assert.ok(respostaDe(leitura({ variacao: { ro: null, lucro: null, custo: CUSTO_SOBE }, rotuloCentro: "núcleo" }), "custo").includes("O núcleo que mais subiu foi Contrato Alfa"));
  assert.ok(respostaDe(leitura({ variacao: { ro: null, lucro: null, custo: CUSTO_SOBE }, emAndamento: true }), "custo").endsWith("os custos ainda estão sendo lançados."));
  const cai = explicacaoDe("custo", [["centro", [itemV("Contrato Alfa", 100_000, 110_000), itemV("Contrato Beta", 145_000, 155_000)]], ["conta", [itemV("Aço estrutural", 185_000, 200_000), itemV("Combustível", 60_000, 65_000)]]]);
  assert.equal(
    respostaDe(leitura({ variacao: { ro: null, lucro: null, custo: cai } }), "custo"),
    `O custo total caiu ${nb("R$ 20 mil")} (7,5%) de fevereiro de 2026 para março de 2026. Nenhuma conta subiu. A maior queda foi em Aço estrutural (${neg("R$ 15 mil")}).`,
  );
  const igual = explicacaoDe("custo", [["centro", [itemV("Contrato Alfa", 100, 100)]], ["conta", [itemV("Aço estrutural", 100, 100)]]]);
  assert.equal(respostaDe(leitura({ variacao: { ro: null, lucro: null, custo: igual } }), "custo"), "O custo total ficou igual ao de fevereiro de 2026. Nenhuma conta subiu.");
  const soContas = explicacaoDe("custo", [["conta", CONTAS_SOBE]]);
  assert.equal(daLeitura(leitura({ variacao: { ro: null, lucro: null, custo: soContas } }), "custo"), undefined, "precisa das contas e dos centros");
});

test("leitura: quem sustenta o resultado (curva ABC pelo resultado acumulado) e quais contratos preocupam", () => {
  const abc = [
    contratoDoRito("1", "Contrato A", 500_000, 2_000_000), contratoDoRito("2", "Contrato B", 300_000, 1_500_000), contratoDoRito("3", "Contrato C", 100_000, 800_000),
    contratoDoRito("4", "Contrato D", 60_000, 500_000), contratoDoRito("5", "Contrato E", 40_000, 400_000),
  ];
  const l = leitura({ contratos: abc });
  assert.deepEqual(l.map((x) => x.id), ["mes", "sustenta", "preocupa", "adm"]);
  const s = daLeitura(l, "sustenta");
  assert.ok(s);
  assert.equal(s.pergunta, "Quem sustenta o resultado?");
  assert.equal(s.resposta, `2 contratos respondem por 80% do resultado positivo acumulado até março (são 5 contratos com resultado positivo): Contrato A (${nb("R$ 500 mil")}), Contrato B (${nb("R$ 300 mil")}).`);
  assert.deepEqual(s.destino, { tipo: "aba", aba: "contratos" });
  assert.equal(s.rotuloDoDestino, "Ver os contratos");
  assert.equal(respostaDe(l, "preocupa"), "Nenhum contrato fecha o acumulado até março com resultado negativo.");
  assert.equal(daLeitura(l, "preocupa")?.tom, "neutro");
  // so' um contrato na faixa A
  const um = leitura({ contratos: [contratoDoRito("1", "Contrato A", 800_000), contratoDoRito("2", "Contrato B", 100_000), contratoDoRito("3", "Contrato C", 50_000), contratoDoRito("4", "Contrato D", 50_000)] });
  assert.equal(respostaDe(um, "sustenta"), `1 contrato responde por 80% do resultado positivo acumulado até março (são 4 contratos com resultado positivo): Contrato A (${nb("R$ 800 mil")}).`);
  // mais de tres na faixa A: os tres maiores e "outros"
  const cinco = leitura({ contratos: [1, 2, 3, 4, 5].map((n) => contratoDoRito(String(n), `Contrato ${n}`, 100_000)) });
  assert.equal(
    respostaDe(cinco, "sustenta"),
    `4 contratos respondem por 80% do resultado positivo acumulado até março (são 5 contratos com resultado positivo): Contrato 1 (${nb("R$ 100 mil")}), Contrato 2 (${nb("R$ 100 mil")}), Contrato 3 (${nb("R$ 100 mil")}) e outros.`,
  );
  // um so' contrato positivo
  const unico = leitura({ contratos: [contratoDoRito("1", "Contrato A", 120_000), contratoDoRito("2", "Contrato B", -30_000, 300_000)] });
  assert.equal(respostaDe(unico, "sustenta"), `O único contrato com resultado positivo no acumulado até março é Contrato A (${nb("R$ 120 mil")}).`);
  assert.equal(respostaDe(unico, "preocupa"), `1 contrato fecha o acumulado até março com resultado negativo, somando ${neg("R$ 30 mil")}: Contrato B (${neg("R$ 30 mil")}, margem ${MENOS}10,0%).`);
  assert.equal(daLeitura(unico, "preocupa")?.tom, "atencao");
  // nenhum contrato positivo; os negativos, do pior para o menos pior
  const negativos = leitura({ contratos: [contratoDoRito("2", "Contrato C", -10_000, 200_000), contratoDoRito("1", "Contrato B", -30_000, 300_000)] });
  assert.equal(respostaDe(negativos, "sustenta"), "Nenhum contrato tem resultado positivo no acumulado até março.");
  assert.equal(
    respostaDe(negativos, "preocupa"),
    `2 contratos fecham o acumulado até março com resultado negativo, somando ${neg("R$ 40 mil")}: Contrato B (${neg("R$ 30 mil")}, margem ${MENOS}10,0%); Contrato C (${neg("R$ 10 mil")}, margem ${MENOS}5,0%).`,
  );
  // mais de tres negativos e contrato sem base (sem margem)
  const quatro = leitura({ contratos: [contratoDoRito("1", "Contrato W", -5_000), contratoDoRito("2", "Contrato X", -4_000, 40_000), contratoDoRito("3", "Contrato Y", -3_000, 30_000), contratoDoRito("4", "Contrato Z", -2_000, 20_000)] });
  assert.equal(
    respostaDe(quatro, "preocupa"),
    `4 contratos fecham o acumulado até março com resultado negativo, somando ${neg("R$ 14 mil")}: Contrato W (${neg("R$ 5 mil")}); Contrato X (${neg("R$ 4 mil")}, margem ${MENOS}10,0%); Contrato Y (${neg("R$ 3 mil")}, margem ${MENOS}10,0%) e outros.`,
  );
  // sem contratos nao ha nenhuma das duas
  assert.equal(daLeitura(leitura({ contratos: [] }), "sustenta"), undefined);
  assert.equal(daLeitura(leitura({ contratos: [] }), "preocupa"), undefined);
});

test("leitura: o custo ADM contra o faturamento do mes e do ano; sem faturamento nao ha percentual; so' na visao da empresa", () => {
  const adm = daLeitura(leitura(), "adm");
  assert.ok(adm);
  assert.equal(adm.pergunta, "O custo ADM está pesando?");
  assert.equal(adm.resposta, `O custo ADM foi ${nb("R$ 80 mil")} em março de 2026, 8,0% do faturamento do mês. No ano até março, ele equivale a 8,0% do faturamento.`);
  assert.deepEqual(adm.destino, { tipo: "gaveta", metrica: "adm", acumulado: false });
  assert.equal(respostaDe(leitura({ fat: R(0, 2_500_000, 0, 0) }), "adm"), `O custo ADM foi ${nb("R$ 80 mil")} em março de 2026. No ano até março, ele equivale a 8,0% do faturamento.`);
  assert.equal(daLeitura(leitura({ fat: R(0, 0, 0, 0) }), "adm"), undefined, "sem faturamento nenhum nao ha como comparar");
  assert.equal(daLeitura(leitura({ empresa: false, adm: null, lucro: null }), "adm"), undefined, "area e cliente nao tem custo ADM");
});

test("leitura: todos os textos juntos, na ordem, com espaco que nao quebra, sinal de menos de verdade e destino da gaveta ou da aba", () => {
  const abc = [contratoDoRito("1", "Contrato A", 500_000, 2_000_000), contratoDoRito("2", "Contrato B", 300_000, 1_500_000), contratoDoRito("3", "Contrato C", -20_000, 400_000)];
  const l = leitura({ variacao: { ro: null, lucro: explicacaoDe("lucro", [["natureza", ITENS_LUCRO]]), custo: CUSTO_SOBE }, contratos: abc, emAndamento: true });
  assert.deepEqual(l.map((x) => x.id), ["mes", "variacao", "custo", "sustenta", "preocupa", "adm"]);
  for (const x of l) {
    assert.ok(!/R\$ /.test(x.resposta), `${x.id}: depois do R$ o espaco nao pode quebrar a linha`);
    assert.ok(!/\d mil|\d mi\b/.test(x.resposta), `${x.id}: entre o numero e a unidade o espaco nao pode quebrar a linha`);
    assert.ok(!/-R\$/.test(x.resposta), `${x.id}: o sinal e' o de menos, nao o hifen`);
    assert.ok(x.pergunta.endsWith("?") && x.resposta.trim().endsWith("."), `${x.id}: pergunta e resposta completas`);
    assert.equal(x.resposta, x.resposta.trim(), `${x.id}: sem espaco sobrando`);
  }
  assert.deepEqual(l.map((x) => x.tom), ["neutro", "neutro", "neutro", "neutro", "atencao", "neutro"], "so' o contrato com resultado negativo pede atencao");
  assert.deepEqual(
    l.map((x) => (x.destino === null ? "nenhum" : x.destino.tipo === "aba" ? `aba:${x.destino.aba}` : `gaveta:${x.destino.metrica}`)),
    ["gaveta:lucro", "gaveta:lucro", "gaveta:custo", "aba:contratos", "aba:contratos", "gaveta:adm"],
  );
});

// ------------------------------------------------------------------------------------------------ passos da ponte que abrem "de onde vem este numero"

test("passos da ponte: abre a gaveta o passo cujo numero e' o mesmo da gaveta (receita liquida, impostos, pessoal, resultado, ADM e lucro)", () => {
  const idx = [0, 1, 2];
  const liquida = ponteDoAno(CONTRATOS, CENTROS_ADM, idx, LIQ);
  const bruta = ponteDoAno(CONTRATOS, CENTROS_ADM, idx, BRUTA);
  const ids = (p: PassoDaPonte[]): string[] => p.map((x) => x.id);
  assert.deepEqual(ids(liquida), ["receita", "retencoes", "liquida", "custos", "pessoal", "resultado", "adm", "lucro"]);
  assert.deepEqual(ids(bruta), ["receita", "custos", "pessoal", "resultado", "adm", "lucro"]);
  const mapa = (passos: PassoDaPonte[]) => passos.map((p) => [p.id, metricaDoPasso(p.id, passos)]);
  assert.deepEqual(mapa(liquida), [["receita", null], ["retencoes", null], ["liquida", "fat"], ["custos", null], ["pessoal", "pessoal"], ["resultado", "ro"], ["adm", "adm"], ["lucro", "lucro"]]);
  assert.deepEqual(mapa(bruta), [["receita", "fat"], ["custos", null], ["pessoal", "pessoal"], ["resultado", "ro"], ["adm", "adm"], ["lucro", "lucro"]]);
  const comImposto = ponteDoAno([{ ...ENG, impostos: [10, 20, 0] }, AMB], CENTROS_ADM, idx, LIQ);
  assert.equal(metricaDoPasso("impostos", comImposto), "impostos", "o passo dos impostos dos contratos abre a composicao dos impostos");
  assert.deepEqual(mapa(ponteDoAno(CONTRATOS, null, idx, LIQ)).slice(-1), [["resultado", "ro"]], "area e cliente: a ponte termina no resultado");
  assert.equal(metricaDoPasso("receita", liquida), null, "na receita liquida o faturamento e' a receita liquida, nao a bruta");
  assert.equal(metricaDoPasso("receita", bruta), "fat");
});

// ------------------------------------------------------------------------------------------------ tudo fecha com os totais: pessoal (CLT e PJ), timesheet, rateio ADM e impostos
// Tres centros INVENTADOS: dois contratos (911 e 912) e um nucleo ADM (913). O timesheet passa 50, 50 e 100 do 911 para o 912; o rateio ADM passa 100 por mes do 913 para os contratos (60 e 40);
// o PJ acompanha as duas divisoes (20, 20 e 40 no timesheet; 20 por mes no rateio). As divisoes so' mudam o custo de lugar: o total da empresa nao muda.

type SeriesD = { receita: number[]; retencoes?: number[]; custo: number[]; impostos: number[]; pessoal: number[]; timesheet: number[]; rateioAdm: number[]; pj: PjDoCentro };
const pjD = (lancado: number[], timesheet: number[], rateioAdm: number[]): PjDoCentro => ({ lancado, timesheet, rateioAdm });
const centroD = (codccu: string, tipo: FichaDoCentro["tipo"], area: Area | null, s: SeriesD): LinhaDoResultado => ({
  ...linha(ficha(codccu, tipo, area), { receita: s.receita, retencoes: s.retencoes, custo: s.custo, pessoal: s.pessoal }),
  timesheet: s.timesheet, rateioAdm: s.rateioAdm, pj: s.pj, impostos: s.impostos,
});
const D_A = centroD("911", "CONTRATO", "ENGENHARIA", {
  receita: [1000, 1000, 1000], retencoes: [100, 100, 100], custo: [300, 300, 300], impostos: [60, 60, 60], pessoal: [400, 450, 500], timesheet: [-50, -50, -100], rateioAdm: [60, 60, 60], pj: pjD([100, 100, 100], [-20, -20, -40], [10, 10, 10]),
});
const D_B = centroD("912", "CONTRATO", "AMBIENTAL", {
  receita: [500, 500, 500], custo: [100, 100, 100], impostos: [25, 25, 25], pessoal: [240, 240, 240], timesheet: [50, 50, 100], rateioAdm: [40, 40, 40], pj: pjD([30, 30, 30], [20, 20, 40], [10, 10, 10]),
});
const D_ADM = centroD("913", "ADMINISTRATIVO", "ADMINISTRATIVO", {
  receita: [0, 0, 0], custo: [50, 50, 50], impostos: [15, 15, 15], pessoal: [200, 200, 200], timesheet: [0, 0, 0], rateioAdm: [-100, -100, -100], pj: pjD([40, 40, 40], [0, 0, 0], [-20, -20, -20]),
});
const D_CONTRATOS = [D_A, D_B];
const D_ADMS = [D_ADM];
const D_TODAS = [D_A, D_B, D_ADM];
const D_IDX = [0, 1, 2];
// o que a API entrega dos impostos da empresa: o Senior lancou 100 por mes no ADM; depois de dividir ficam 60 no 911, 25 no 912 e 15 no 913
const API_IMPOSTOS = {
  base: "pagamento" as const,
  centros: [
    { impostosEmpresa: { pagamento: { lancado: [0, 0, 0], rateado: [60, 60, 60] } } },
    { impostosEmpresa: { pagamento: { lancado: [0, 0, 0], rateado: [25, 25, 25] } } },
    { impostosEmpresa: { pagamento: { lancado: [100, 100, 100], rateado: [15, 15, 15] } } },
  ],
};
const duasPontas = (f: Fechamento) => f.itens.map((i) => [i.id, i.a.valor, i.b.valor, i.diferenca, i.bate]);
const somaCentavos = (xs: ReadonlyArray<number>): number => xs.reduce((s, v) => s + Math.round(v * 100), 0);

test("recebido e cedido: quem ganhou soma o recebido, quem perdeu soma o cedido (em modulo), em centavos exatos", () => {
  assert.deepEqual(recebidoECedido([5000, -3000, -2000, 0]), { recebido: 50, cedido: 50 });
  assert.deepEqual(recebidoECedido([]), { recebido: 0, cedido: 0 });
  assert.deepEqual(recebidoECedido([1, 2, -4]), { recebido: 0.03, cedido: 0.04 }, "em centavos nao ha erro de ponto flutuante");
  assert.deepEqual(recebidoECedido([10, 20, -29]), { recebido: 0.3, cedido: 0.29 });
});

test("fechamento das divisoes: timesheet, rateio ADM, PJ e impostos so' mudam o custo de lugar; as duas pontas de cada um fecham ao centavo", () => {
  const f = fecharDivisoes({ todas: D_TODAS, idx: D_IDX, comPessoal: true, impostos: API_IMPOSTOS });
  assert.deepEqual(duasPontas(f), [
    ["timesheet", 200, 200, 0, true],
    ["rateioAdm", 300, 300, 0, true],
    ["timesheetPj", 80, 80, 0, true],
    ["rateioAdmPj", 60, 60, 0, true],
    ["impostos", 300, 300, 0, true],
  ]);
  assert.deepEqual([f.bate, f.divergentes], [true, 0]);
  assert.deepEqual([f.itens[0].a.rotulo, f.itens[0].b.rotulo], ["Recebido pelos centros", "Cedido pelos centros"]);
  assert.deepEqual([f.itens[4].a.rotulo, f.itens[4].b.rotulo], ["Lançado no Senior", "Contratos + ADM"]);
  // so' janeiro
  assert.deepEqual(duasPontas(fecharDivisoes({ todas: D_TODAS, idx: [0], comPessoal: true, impostos: API_IMPOSTOS })), [
    ["timesheet", 50, 50, 0, true], ["rateioAdm", 100, 100, 0, true], ["timesheetPj", 20, 20, 0, true], ["rateioAdmPj", 20, 20, 0, true], ["impostos", 100, 100, 0, true],
  ]);
  assert.deepEqual(fecharDivisoes({ todas: D_TODAS, idx: [-1, 0], comPessoal: true, impostos: API_IMPOSTOS }), fecharDivisoes({ todas: D_TODAS, idx: [0], comPessoal: true, impostos: API_IMPOSTOS }), "mes que a API nao tem conta zero");
});

test("fechamento das divisoes: so' aparece o que a tela tem (sem acesso ao pessoal, sem PJ, sem impostos ou sem movimento nao ha o que provar)", () => {
  assert.deepEqual(fecharDivisoes({ todas: D_TODAS, idx: D_IDX, comPessoal: false, impostos: API_IMPOSTOS }).itens.map((i) => i.id), ["impostos"], "sem pessoal so' os impostos");
  assert.deepEqual(fecharDivisoes({ todas: D_TODAS, idx: D_IDX, comPessoal: true, impostos: null }).itens.map((i) => i.id), ["timesheet", "rateioAdm", "timesheetPj", "rateioAdmPj"]);
  assert.deepEqual(fecharDivisoes({ todas: D_TODAS.map((l) => ({ ...l, pj: undefined })), idx: D_IDX, comPessoal: true, impostos: API_IMPOSTOS }).itens.map((i) => i.id), ["timesheet", "rateioAdm", "impostos"], "sem a abertura do PJ nao ha as duas do PJ");
  const semMovimento = fecharDivisoes({ todas: [ENG, AMB, ADM], idx: D_IDX, comPessoal: true, impostos: null });
  assert.deepEqual([semMovimento.itens, semMovimento.bate, semMovimento.divergentes], [[], true, 0]);
  const semRateio = D_TODAS.map((l) => ({ ...l, rateioAdm: [0, 0, 0], pj: l.pj ? { ...l.pj, rateioAdm: [0, 0, 0] } : l.pj }));
  assert.deepEqual(fecharDivisoes({ todas: semRateio, idx: D_IDX, comPessoal: true, impostos: null }).itens.map((i) => i.id), ["timesheet", "timesheetPj"], "com o botao Sem rateio ADM as linhas chegam sem o rateio");
});

test("fechamento das divisoes: a diferenca de verdade e' acusada, a de arredondamento (1 centavo) nao", () => {
  const timesheetDe = (centavosAMais: number) => {
    const f = fecharDivisoes({ todas: [{ ...D_B, timesheet: [50 + centavosAMais / 100, 50, 100] }, D_A, D_ADM], idx: D_IDX, comPessoal: true, impostos: null });
    const t = f.itens.find((i) => i.id === "timesheet");
    return [t?.a.valor, t?.b.valor, t?.diferenca, t?.bate, f.bate, f.divergentes];
  };
  assert.deepEqual(timesheetDe(0), [200, 200, 0, true, true, 0]);
  assert.deepEqual(timesheetDe(1), [200.01, 200, 0.01, true, true, 0], "1 centavo e' arredondamento");
  assert.deepEqual(timesheetDe(2), [200.02, 200, 0.02, false, false, 1], "2 centavos ja e' diferenca");
  // imposto dividido que nao fecha com o que o Senior lancou
  const torto = { ...API_IMPOSTOS, centros: [{ impostosEmpresa: { pagamento: { lancado: [0, 0, 0], rateado: [60, 60, 59.97] } } }, ...API_IMPOSTOS.centros.slice(1)] };
  const imp = fecharDivisoes({ todas: [], idx: D_IDX, comPessoal: false, impostos: torto }).itens[0];
  assert.deepEqual([imp.a.valor, imp.b.valor, imp.diferenca, imp.bate], [300, 299.97, 0.03, false]);
  // timesheet de um lado so' (o que sai nao entra em lugar nenhum)
  const soUmLado = fecharDivisoes({ todas: [D_A, D_ADM], idx: D_IDX, comPessoal: true, impostos: null });
  assert.deepEqual([soUmLado.bate, soUmLado.itens[0].a.valor, soUmLado.itens[0].b.valor], [false, 0, 200], "so' o 911 e o 913: o 912, que recebia, ficou de fora");
});

test("fechamento dos impostos: vale a base escolhida (pagamento ou competencia), cada uma com os seus numeros; o centro sem a base fica de fora", () => {
  const centros = [
    { impostosEmpresa: { pagamento: { lancado: [0, 0, 0], rateado: [60, 60, 60] }, competencia: { lancado: [0, 0, 0], rateado: [40, 40, 40] } } },
    { impostosEmpresa: { pagamento: { lancado: [100, 100, 100], rateado: [40, 40, 40] }, competencia: { lancado: [90, 90, 90], rateado: [50, 50, 50] } } },
    { impostosEmpresa: { pagamento: { lancado: [5, 5, 5], rateado: [5, 5, 5] } } },
  ];
  const imposto = (base: "pagamento" | "competencia") => fecharDivisoes({ todas: [], idx: D_IDX, comPessoal: false, impostos: { centros, base } }).itens[0];
  assert.deepEqual([imposto("pagamento").a.valor, imposto("pagamento").b.valor, imposto("pagamento").bate], [315, 315, true]);
  assert.deepEqual([imposto("competencia").a.valor, imposto("competencia").b.valor, imposto("competencia").bate], [270, 270, true], "o terceiro centro nao tem a competencia e nao entra");
});

test("pessoal de cada centro: lancado + timesheet = custo do centro, + rateio ADM = pessoal no resultado, CLT + PJ = pessoal, e todos os centros juntos dao zero no timesheet e no rateio", () => {
  const q = quadroDePessoal(D_TODAS, D_IDX);
  assert.deepEqual(q.centros.map((c) => [c.codccu, c.p.lancadas, c.p.timesheet, c.p.doCentro, c.p.rateioAdm, c.p.noResultado, c.pj]), [
    ["911", 1370, -200, 1170, 180, 1350, 250],
    ["912", 400, 200, 600, 120, 720, 200],
    ["913", 900, 0, 900, -300, 600, 60],
  ]);
  for (const c of q.centros) {
    assert.equal(Math.round((c.p.lancadas + c.p.timesheet) * 100), Math.round(c.p.doCentro * 100), `${c.codccu}: lancado + timesheet = custo do centro`);
    assert.equal(Math.round((c.p.doCentro + c.p.rateioAdm) * 100), Math.round(c.p.noResultado * 100), `${c.codccu}: custo do centro + rateio = pessoal no resultado`);
  }
  assert.deepEqual([q.soma.lancadas, q.soma.timesheet, q.soma.doCentro, q.soma.rateioAdm, q.soma.noResultado, q.pj], [2670, 0, 2670, 0, 2670, 510], "a empresa inteira: so' o lugar mudou");
  assert.deepEqual(conservacaoDePessoal(D_TODAS, D_IDX), { timesheet: 0, rateioAdm: 0, confere: true });
  const soContratos = conservacaoDePessoal(D_CONTRATOS, D_IDX);
  assert.deepEqual([soContratos.timesheet, soContratos.rateioAdm, soContratos.confere], [0, 300, false], "so' parte dos centros: o rateio nao zera, e a conferencia nao vale");
  assert.equal(conservacaoDePessoal([D_A, D_ADM], D_IDX).confere, false, "sem o 912 o timesheet do 911 fica sem destino");
  // sem a abertura do PJ o quadro nao inventa a divisao
  const semPj = quadroDePessoal([ENG, AMB], D_IDX);
  assert.equal(semPj.pj, undefined);
  assert.ok(semPj.centros.every((c) => !("pj" in c)));
});

test("PJ do pessoal: soma do lancado, do timesheet e do rateio ADM; sem a abertura (ou sem pessoal) nao existe", () => {
  assert.equal(pjDoPessoal(D_CONTRATOS, D_IDX, LIQ), 450);
  assert.equal(pjDoPessoal(D_ADMS, D_IDX, LIQ), 60);
  assert.equal(pjDoPessoal(D_CONTRATOS, [1], LIQ), 150, "so' fevereiro: 90 do 911 e 60 do 912");
  assert.equal(pjDoPessoal(D_CONTRATOS, D_IDX, { liquida: true, comPessoal: false }), null);
  assert.equal(pjDoPessoal([ENG, AMB], D_IDX, LIQ), null, "a API nao trouxe a abertura");
  assert.equal(pjDoPessoal(D_CONTRATOS.map((l) => ({ ...l, pj: undefined })), D_IDX, LIQ), null);
});

test("ponte: o pessoal e' um passo so' (CLT + PJ), o custo ADM mostra os impostos da empresa ao lado dos custos dos nucleos, e a conta fecha de ponta a ponta", () => {
  const p = ponteDoAno(D_CONTRATOS, D_ADMS, D_IDX, LIQ);
  assert.deepEqual(p.map((x) => [x.id, x.valor]), [["receita", 4500], ["retencoes", 300], ["liquida", 4200], ["custos", 945], ["impostos", 255], ["pessoal", 2070], ["resultado", 930], ["adm", 750], ["lucro", 180]]);
  const partesDe = (id: string) => {
    const x = passo(p, id);
    assert.ok(x.partes, `${id} tem partes`);
    return x.partes;
  };
  assert.deepEqual(partesDe("pessoal").map((x) => [x.rotulo, x.valor]), [["CLT", 1620], ["PJ da sede", 450]]);
  assert.deepEqual(partesDe("adm").map((x) => [x.rotulo, x.valor]), [["Custos e pessoal dos núcleos", 705], ["Impostos da empresa", 45]]);
  for (const id of ["pessoal", "adm"]) assert.equal(somaCentavos(partesDe(id).map((x) => x.valor)), Math.round(passo(p, id).valor * 100), `${id}: a soma das partes e' o passo`);
  assert.ok(Math.abs((partesDe("pessoal")[0].pct as number) - 1620 / 4200) < 1e-12, "os percentuais das partes sao sobre a mesma receita do passo");
  assert.equal(passo(p, "liquida").valor - passo(p, "custos").valor - passo(p, "impostos").valor - passo(p, "pessoal").valor, passo(p, "resultado").valor, "liquida - custos - impostos - pessoal = resultado");
  assert.equal(passo(p, "resultado").valor - passo(p, "adm").valor, passo(p, "lucro").valor, "resultado - custo ADM = lucro");
  assert.equal(passo(p, "retencoes").valor, passo(p, "receita").valor - passo(p, "liquida").valor, "receita - retencoes = receita liquida");
  // sem a abertura do PJ e sem imposto no ADM os passos nao se abrem
  const semAbertura = ponteDoAno(D_CONTRATOS.map((l) => ({ ...l, pj: undefined })), D_ADMS.map((l) => ({ ...l, impostos: undefined })), D_IDX, LIQ);
  assert.equal(passo(semAbertura, "pessoal").partes, undefined);
  assert.equal(passo(semAbertura, "adm").partes, undefined);
  assert.equal(passo(semAbertura, "pessoal").valor, 2070, "o valor do passo nao muda por causa da abertura");
});

test("explicar o pessoal: CLT e PJ, de onde vem (lancado, timesheet e rateio ADM) e por contrato; o quadro mostra os nucleos ADM e o total da empresa", () => {
  const pessoal = (periodo: PeriodoDaVariacao, extra: Partial<EntradaDeExplicacao> = {}) => explicar({ metrica: "pessoal", contratos: D_CONTRATOS, adm: D_ADMS, custos: [], meses: MESES, tipo: "todos", opcoes: LIQ, periodo, ...extra });
  const ex = pessoal(P_ACUM);
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.base, ex.sentido], [2070, null, "menor"]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.rotulo, d.fecha]), [["vinculo", "CLT e PJ", true], ["origem", "De onde vem", true], ["contrato", "Por contrato", true]]);
  assert.deepEqual(dimensao(ex, "vinculo").lista.itens.map((i) => [i.id, i.atual]), [[ID_CLT, 1620], [ID_PJ, 450]]);
  assert.deepEqual(dimensao(ex, "origem").lista.itens.map((i) => [i.id, i.atual]), [[ID_LANCADO, 1770], [ID_TIMESHEET, 0], [ID_RATEIO, 300]]);
  assert.deepEqual([porId(dimensao(ex, "contrato").lista.itens, "911").atual, porId(dimensao(ex, "contrato").lista.itens, "912").atual], [1350, 720]);
  assert.ok(ex.quadro);
  assert.equal(ex.quadro.titulo, "Onde está o custo de pessoal da empresa");
  assert.deepEqual(ex.quadro.linhas.map((l) => [l.id, l.atual, l.esteNumero, l.partes.map((x) => x.valor)]), [["contratos", 2070, true, [1620, 450]], ["nucleos", 600, false, [540, 60]]]);
  assert.deepEqual([ex.quadro.total.rotulo, ex.quadro.total.atual, ex.quadro.total.partes.map((x) => x.valor)], ["Pessoal da empresa", 2670, [2160, 510]]);
  assert.equal(ex.quadro.baseDoPct, 4500, "os percentuais do quadro sao sobre a receita bruta dos contratos");
  assert.ok(Math.abs((ex.quadro.linhas[0].pct as number) - 2070 / 4500) < 1e-12);
  assert.ok(ex.quadro.nota, "o rateio ADM mudou custo de lugar: o quadro diz que o total da empresa nao muda");
  // fevereiro contra janeiro
  const fev = pessoal(P_FEV);
  assert.ok(fev && fev.quadro);
  assert.deepEqual([fev.atual, fev.base, fev.delta], [690, 640, 50]);
  assert.deepEqual(dimensao(fev, "vinculo").lista.itens.map((i) => [i.atual, i.base, i.delta]), [[540, 490, 50], [150, 150, 0]]);
  assert.deepEqual([fev.quadro.total.atual, fev.quadro.total.base], [890, 840]);
  // sem o ADM (area ou cliente) nao ha quadro; sem pessoal ou sem a abertura do PJ as dimensoes mudam
  assert.equal(pessoal(P_ACUM, { adm: null })?.quadro, null);
  assert.equal(pessoal(P_ACUM, { opcoes: { liquida: true, comPessoal: false } }), null);
  assert.deepEqual(pessoal(P_ACUM, { contratos: D_CONTRATOS.map((l) => ({ ...l, pj: undefined })) })?.dimensoes.map((d) => d.id), ["origem", "contrato"]);
  assert.equal(pessoal(P_ACUM, { contratos: [] }), null);
});

test("explicar os impostos: por contrato, e o quadro mostra os retidos nas notas, os dos contratos e os da empresa no ADM somando ao total", () => {
  const impostos = (periodo: PeriodoDaVariacao, extra: Partial<EntradaDeExplicacao> = {}) => explicar({ metrica: "impostos", contratos: D_CONTRATOS, adm: D_ADMS, custos: [], meses: MESES, tipo: "todos", opcoes: LIQ, periodo, ...extra });
  const ex = impostos(P_ACUM);
  assert.ok(ex && ex.quadro);
  assert.deepEqual([ex.atual, ex.sentido], [255, "menor"]);
  assert.deepEqual(dimensao(ex, "contrato").lista.itens.map((i) => [i.id, i.atual]).sort(), [["911", 180], ["912", 75]]);
  assert.deepEqual(ex.quadro.linhas.map((l) => [l.id, l.atual, l.esteNumero]), [["retidos", 300, false], ["contratos", 255, true], ["empresa", 45, false]]);
  assert.deepEqual([ex.quadro.total.rotulo, ex.quadro.total.atual], ["Total de impostos", 600]);
  assert.equal(somaCentavos(ex.quadro.linhas.map((l) => l.atual)), Math.round(ex.quadro.total.atual * 100), "retidos + contratos + empresa = total");
  assert.equal(ex.quadro.baseDoPct, 4500);
  // o numero do quadro e o da gaveta e o do passo da ponte sao o mesmo
  assert.equal(ex.quadro.linhas[1].atual, ex.atual);
  assert.equal(ex.atual, passo(ponteDoAno(D_CONTRATOS, D_ADMS, D_IDX, LIQ), "impostos").valor);
  // fevereiro contra janeiro: tudo igual
  const fev = impostos(P_FEV);
  assert.ok(fev && fev.quadro);
  assert.deepEqual([fev.atual, fev.base, fev.delta, fev.quadro.total.atual, fev.quadro.total.base], [85, 85, 0, 200, 200]);
  // area ou cliente: sem o ADM o quadro tem so' os retidos e os dos contratos
  const semAdm = impostos(P_ACUM, { adm: null });
  assert.ok(semAdm && semAdm.quadro);
  assert.deepEqual(semAdm.quadro.linhas.map((l) => l.id), ["retidos", "contratos"]);
  assert.deepEqual([semAdm.quadro.total.rotulo, semAdm.quadro.total.atual], ["Total nestes contratos", 555]);
  // sem imposto nenhum nos contratos nao ha o que explicar
  assert.equal(impostos(P_ACUM, { contratos: [ENG, AMB] }), null);
  assert.equal(impostos(P_ACUM, { contratos: [] }), null);
});

test("explicar pessoal, impostos e margem: toda abertura e todo quadro fecham com o numero da tela, em qualquer periodo, receita e tipo de custo", () => {
  const periodos: PeriodoDaVariacao[] = [P_FEV, P_MAR, P_ACUM, umPeriodo(periodoDoMes(MESES, "2026-03", "media", ""))];
  const opcoes: Opcoes[] = [LIQ, BRUTA, { liquida: true, comPessoal: false }, { liquida: false, comPessoal: false }];
  let conferidas = 0;
  for (const periodo of periodos) for (const o of opcoes) for (const tipo of ["todos", "proprio", "reembolsavel"] as const) for (const metrica of ["pessoal", "impostos", "margem"] as const) {
    const ex = explicar({ metrica, contratos: D_CONTRATOS, adm: D_ADMS, custos: [], meses: MESES, tipo, opcoes: o, periodo });
    const onde = `${metrica} / ${periodo.comparador} / ${o.liquida ? "liquida" : "bruta"}${o.comPessoal ? "" : " sem pessoal"} / ${tipo}`;
    if (metrica === "pessoal" && !o.comPessoal) { assert.equal(ex, null, `${onde}: sem acesso ao pessoal nao ha o que abrir`); continue; }
    assert.ok(ex, `${onde} existe`);
    for (const d of ex.dimensoes) { assert.ok(d.fecha, `${onde} / ${d.id}: a soma da abertura e' o numero`); conferidas++; }
    if (ex.quadro) {
      assert.equal(somaCentavos(ex.quadro.linhas.map((l) => l.atual)), Math.round(ex.quadro.total.atual * 100), `${onde}: as linhas do quadro somam o total`);
      if (ex.quadro.linhas.every((l) => l.base !== null)) assert.equal(somaCentavos(ex.quadro.linhas.map((l) => l.base ?? 0)), Math.round((ex.quadro.total.base ?? 0) * 100), `${onde}: e na base de comparacao tambem`);
      for (const l of [...ex.quadro.linhas, ex.quadro.total]) if (l.partes.length > 0) assert.equal(somaCentavos(l.partes.map((x) => x.valor)), Math.round(l.atual * 100), `${onde} / ${l.id}: CLT + PJ = a linha`);
      conferidas++;
    }
  }
  // 48 combinacoes (4 periodos x 4 formas de receita e pessoal x 3 tipos): com pessoal, 3 aberturas e 1 quadro do pessoal, 1 abertura e 1 quadro dos impostos e 1 abertura da margem (7); sem pessoal, so' impostos e margem (3)
  assert.equal(conferidas, 4 * 3 * (2 * 7 + 2 * 3), "dimensoes e quadros conferidos em todas as combinacoes");
});

test("detalhe de uma linha da composicao: pessoal em CLT e PJ, de onde vem, quais contratos e o que ha no custo ADM; cada lista fecha com a linha que abre", () => {
  const det = (dimId: DimensaoDaExplicacao["id"], itemId: string, metrica: MetricaId = "pessoal") => detalheDaComposicao({ metrica, dimId, itemId, contratos: D_CONTRATOS, adm: D_ADMS, periodo: P_ACUM, opcoes: LIQ });
  const valores = (d: ReturnType<typeof det>) => (d ? [d.rotulo, d.itens.map((i) => [i.id, i.atual])] : null);
  assert.deepEqual(valores(det("vinculo", ID_CLT)), ["De onde vem", [[`${ID_CLT}|${ID_LANCADO}`, 1380], [`${ID_CLT}|${ID_TIMESHEET}`, 0], [`${ID_CLT}|${ID_RATEIO}`, 240]]]);
  assert.deepEqual(valores(det("vinculo", ID_PJ)), ["De onde vem", [[`${ID_PJ}|${ID_LANCADO}`, 390], [`${ID_PJ}|${ID_TIMESHEET}`, 0], [`${ID_PJ}|${ID_RATEIO}`, 60]]]);
  assert.deepEqual(valores(det("origem", ID_LANCADO)), ["Quais contratos", [["911", 1370], ["912", 400]]]);
  assert.deepEqual(valores(det("origem", ID_TIMESHEET)), ["Quais contratos", [["911", -200], ["912", 200]]], "o timesheet: um cede, o outro recebe");
  assert.deepEqual(valores(det("origem", ID_RATEIO)), ["Quais contratos", [["911", 180], ["912", 120]]]);
  assert.deepEqual(valores(det("contrato", "911")), ["CLT e PJ", [["911|clt", 1100], ["911|pj", 250]]]);
  assert.deepEqual(valores(det("contrato", "912")), ["CLT e PJ", [["912|clt", 520], ["912|pj", 200]]]);
  assert.equal(det("origem", "pessoal:nao-existe"), null);
  assert.equal(det("contrato", "999"), null);
  // na "da receita ao resultado": o pessoal abre em CLT e PJ (com o sinal da DRE) e o custo ADM abre em custos, pessoal e impostos da empresa, somando ao custo ADM
  assert.deepEqual(valores(det("natureza", "natureza:pessoal", "ro")), ["CLT e PJ", [["natureza:pessoal|clt", -1620], ["natureza:pessoal|pj", -450]]]);
  const adm = det("natureza", "natureza:adm", "lucro");
  assert.ok(adm);
  assert.deepEqual(adm.itens.map((i) => [i.id, i.atual]), [["natureza:adm|custos", -105], ["natureza:adm|pessoal", -600], ["natureza:adm|impostos", -45]]);
  assert.equal(somaCentavos(adm.itens.map((i) => i.atual)), -75000, "custos + pessoal + impostos = o custo ADM da ponte");
  assert.equal(-adm.itens.reduce((s, i) => s + i.atual, 0), passo(ponteDoAno(D_CONTRATOS, D_ADMS, D_IDX, LIQ), "adm").valor);
  // sem a abertura do PJ o detalhe do pessoal nao existe
  assert.equal(detalheDaComposicao({ metrica: "pessoal", dimId: "vinculo", itemId: ID_CLT, contratos: D_CONTRATOS, adm: D_ADMS, periodo: P_ACUM, opcoes: { liquida: true, comPessoal: false } })?.itens.every((i) => i.atual === 0), true);
  assert.equal(det("natureza", "natureza:pessoal", "ro")?.itens.length, 2);
  assert.equal(detalheDaComposicao({ metrica: "ro", dimId: "natureza", itemId: "natureza:pessoal", contratos: D_CONTRATOS.map((l) => ({ ...l, pj: undefined })), adm: null, periodo: P_ACUM, opcoes: LIQ }), null);
});

test("montar as linhas: o PJ e o timesheet vao junto; com o rateio ADM fora dos contratos o PJ do rateio volta aos nucleos, e CLT + PJ continua sendo o pessoal", () => {
  const apiD = (l: LinhaDoResultado, imp: { lancado: number[]; rateado: number[] }): CentroDaApi => {
    const { custo, impostos, ...resto } = l;
    void custo; void impostos;
    return { ...resto, semNota: l.receita.map(() => 0), impostosEmpresa: { pagamento: imp } };
  };
  const centros = [apiD(D_A, { lancado: [0, 0, 0], rateado: [60, 60, 60] }), apiD(D_B, { lancado: [0, 0, 0], rateado: [25, 25, 25] }), apiD(D_ADM, { lancado: [100, 100, 100], rateado: [15, 15, 15] })];
  const ligado = montarLinhas(centros, [], MESES, { base: "pagamento", tipo: "todos" });
  assert.deepEqual(ligado.map((l) => l.pessoal), [D_A.pessoal, D_B.pessoal, D_ADM.pessoal]);
  assert.deepEqual(ligado.map((l) => l.pj), [D_A.pj, D_B.pj, D_ADM.pj]);
  const desligado = montarLinhas(centros, [], MESES, { base: "pagamento", tipo: "todos", rateioAdmNosContratos: false });
  assert.deepEqual(desligado.map((l) => l.pessoal), [[340, 390, 440], [200, 200, 200], [300, 300, 300]], "o rateio sai dos contratos e volta ao nucleo");
  assert.deepEqual(desligado.map((l) => l.rateioAdm), [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  assert.deepEqual(desligado.map((l) => l.pj?.rateioAdm), [[0, 0, 0], [0, 0, 0], [0, 0, 0]], "a parte PJ do rateio volta junto");
  assert.deepEqual(desligado.map((l) => l.pj?.lancado), ligado.map((l) => l.pj?.lancado));
  assert.deepEqual(desligado.map((l) => l.pj?.timesheet), ligado.map((l) => l.pj?.timesheet));
  const totalPessoal = (ls: ReadonlyArray<LinhaDoResultado>) => ls.reduce((s, l) => s + somaCentavos(l.pessoal ?? []), 0);
  assert.equal(totalPessoal(ligado), totalPessoal(desligado), "a divisao do rateio nao muda o pessoal da empresa");
  // CLT por centro = pessoal - PJ; sem o rateio nos contratos o CLT do 911 perde so' a parte CLT do rateio (60 - 10)
  const clt = (l: LinhaDoResultado) => (l.pessoal ?? []).map((v, i) => v - ((l.pj?.lancado[i] ?? 0) + (l.pj?.timesheet[i] ?? 0) + (l.pj?.rateioAdm[i] ?? 0)));
  assert.deepEqual([clt(ligado[0]), clt(desligado[0])], [[310, 360, 430], [260, 310, 380]]);
  // impostos: dividir muda o centro, nunca o total da empresa
  const custoDaEmpresa = (ls: ReadonlyArray<LinhaDoResultado>) => ls.reduce((s, l) => s + somaCentavos(l.custo), 0);
  assert.deepEqual(ligado.map((l) => l.custo), [[60, 60, 60], [25, 25, 25], [-85, -85, -85]], "o 911 e o 912 recebem a parte deles e o ADM Financeiro entrega");
  assert.equal(custoDaEmpresa(ligado), 0);
  const noLancado = montarLinhas(centros, [], MESES, { base: "pagamento", tipo: "todos", impostosNosContratos: false });
  assert.deepEqual(noLancado.map((l) => l.impostos), [[0, 0, 0], [0, 0, 0], [100, 100, 100]], "cada imposto onde o Senior o lancou");
  assert.equal(custoDaEmpresa(noLancado), 0);
});

test("juntar 210 e 230: o PJ, o timesheet e o rateio ADM dos dois centros somam na linha junta; o centro sem a abertura do PJ conta zero", () => {
  const c210 = { ...D_A, codccu: "210", nome: "CCU 210" };
  const c230 = { ...D_B, codccu: "230", nome: "CCU 230" };
  const junta = juntarCentros([c210, c230])[0];
  assert.equal(junta.codccu, "210+230");
  assert.deepEqual(junta.pessoal, [640, 690, 740]);
  assert.deepEqual(junta.pj, { lancado: [130, 130, 130], timesheet: [0, 0, 0], rateioAdm: [20, 20, 20] });
  assert.deepEqual([junta.timesheet, junta.rateioAdm], [[0, 0, 0], [100, 100, 100]]);
  assert.deepEqual(juntarCentros([c210, { ...c230, pj: undefined }])[0].pj, D_A.pj, "so' um dos dois tem a abertura");
  assert.deepEqual(juntarCentros([{ ...c210, pj: undefined }, c230])[0].pj, D_B.pj, "so' o segundo tem a abertura: a linha junta fica com o PJ dele (o primeiro nao pode esconder nem emprestar o seu)");
  assert.equal(juntarCentros([{ ...c210, pj: undefined }, { ...c230, pj: undefined }])[0].pj, undefined, "nenhum tem: a linha junta tambem nao");
});

test("rateio ADM: os movimentos do PJ saem da mesma regra dos movimentos totais (so' o mes em que o que sai e o que entra fecham) e somam zero em cada mes", () => {
  const mes = (m: string, origens: { codccu: string; total: number; pj: number }[], contratos: { codccu: string; valor: number; pj: number }[]): MesDoRateioAdm => ({ mes: m, origens, contratos } as unknown as MesDoRateioAdm);
  const meses = [
    mes("2026-01", [{ codccu: "913", total: 100, pj: 20 }], [{ codccu: "911", valor: 60, pj: 10 }, { codccu: "912", valor: 40, pj: 10 }]),
    mes("2026-02", [{ codccu: "913", total: 100, pj: 20 }], [{ codccu: "911", valor: 60, pj: 10 }, { codccu: "912", valor: 39.99, pj: 10 }]),
    mes("2026-03", [{ codccu: "913", total: 100, pj: 0 }], [{ codccu: "911", valor: 100, pj: 0 }]),
  ];
  const total = movimentosDoRateioAdm(meses);
  const pj = movimentosPjDoRateioAdm(meses);
  assert.deepEqual(total.map((m) => [m.mes, m.codccu, m.valor]), [["2026-01", "913", -100], ["2026-01", "911", 60], ["2026-01", "912", 40], ["2026-03", "913", -100], ["2026-03", "911", 100]]);
  assert.deepEqual(pj.map((m) => [m.mes, m.codccu, m.valor]), [["2026-01", "913", -20], ["2026-01", "911", 10], ["2026-01", "912", 10]], "fevereiro nao fecha: nada se move; marco nao tem PJ: nada a abrir");
  for (const lista of [total, pj]) for (const m of ["2026-01", "2026-02", "2026-03"]) assert.equal(somaCentavos(lista.filter((x) => x.mes === m).map((x) => x.valor)), 0, `${m}: o que sai e' o que entra`);
  // a parte CLT (o resto) de cada movimento nunca passa do movimento todo
  for (const x of pj) { const t = total.find((y) => y.mes === x.mes && y.codccu === x.codccu); assert.ok(t && Math.abs(t.valor) >= Math.abs(x.valor), `${x.codccu}: o PJ cabe dentro do movimento`); }
});

const PESSOAS_DO_RATEIO: PessoaDoRateio[] = [
  { tipo: "CLT", nome: "Ana Exemplo", total: 1000, origem: [{ codccu: "911", nome: "Contrato Alfa", valor: 1000 }], partes: [{ codccu: "912", nome: "Contrato Beta", valor: 600, pct: 0.6 }, { codccu: "911", nome: "Contrato Alfa", valor: 400, pct: 0.4 }] },
  { tipo: "PJ", nome: "Bruno Teste", total: 500.01, origem: [{ codccu: "911", nome: "Contrato Alfa", valor: 500.01 }], partes: [{ codccu: "912", nome: "Contrato Beta", valor: 250.01, pct: 0.5 }, { codccu: "914", nome: "Contrato Gama", valor: 250, pct: 0.5 }] },
  { tipo: "CLT", nome: "Carla Modelo", total: 333.33, origem: [{ codccu: "913", nome: "Núcleo Delta", valor: 333.33 }], partes: [{ codccu: "914", nome: "Contrato Gama", valor: 111.11, pct: 1 / 3 }, { codccu: "911", nome: "Contrato Alfa", valor: 111.11, pct: 1 / 3 }, { codccu: "912", nome: "Contrato Beta", valor: 111.11, pct: 1 / 3 }] },
];

test("timesheet contrato a contrato: as mesmas pessoas viradas do avesso; o total dos contratos e' o custo das pessoas, ao centavo", () => {
  const contratos = contratosDoRateio(PESSOAS_DO_RATEIO);
  assert.deepEqual(contratos.map((c) => [c.codccu, c.total, c.pessoas.map((p) => [p.nome, p.tipo, p.valor])]), [
    ["912", 961.12, [["Ana Exemplo", "CLT", 600], ["Bruno Teste", "PJ", 250.01], ["Carla Modelo", "CLT", 111.11]]],
    ["911", 511.11, [["Ana Exemplo", "CLT", 400], ["Carla Modelo", "CLT", 111.11]]],
    ["914", 361.11, [["Bruno Teste", "PJ", 250], ["Carla Modelo", "CLT", 111.11]]],
  ]);
  assert.deepEqual(conferirContratosDoRateio(PESSOAS_DO_RATEIO), { dividido: 1833.34, custoDasPessoas: 1833.34, fecha: true });
  // um centavo que se perde na divisao aparece
  const torta = PESSOAS_DO_RATEIO.map((p, i) => (i === 2 ? { ...p, partes: [{ ...p.partes[0], valor: 111.1 }, ...p.partes.slice(1)] } : p));
  assert.deepEqual(conferirContratosDoRateio(torta), { dividido: 1833.33, custoDasPessoas: 1833.34, fecha: false });
  assert.deepEqual(contratosDoRateio([]), []);
  assert.deepEqual(conferirContratosDoRateio([]), { dividido: 0, custoDasPessoas: 0, fecha: true });
});

test("leitura: a conta de quem sustenta e de quem preocupa soma ao numero da frase e ao resultado operacional acumulado do cartao, ao centavo", () => {
  const c = [
    contratoDoRito("1", "Contrato A", 900, 3000), contratoDoRito("2", "Contrato B", 600, 2000), contratoDoRito("3", "Contrato C", 300, 1500),
    contratoDoRito("4", "Contrato D", 100, 500), contratoDoRito("5", "Contrato E", -150, 1000), contratoDoRito("6", "Contrato F", -50, 400),
  ];
  const l = leitura({ contratos: c, ro: R(300, 1700, 400, 250) });
  const s = daLeitura(l, "sustenta")?.conta;
  assert.ok(s);
  assert.deepEqual(s.linhas.map((x) => [x.id, x.rotulo, x.resultado, x.faturamento]), [["1", "Contrato A", 900, 3000], ["2", "Contrato B", 600, 2000], ["3", "Contrato C", 300, 1500], ["faixa-a", "Faixa A: 3 contratos", 1800, 6500], ["4", "Contrato D", 100, 500]]);
  const faixaA = s.linhas.find((x) => x.id === "faixa-a");
  assert.ok(faixaA && faixaA.parte !== null && Math.abs(faixaA.parte - 1800 / 1900) < 1e-12, "a faixa A pesa o que a frase diz (95%)");
  assert.ok(respostaDe(l, "sustenta").includes("3 contratos respondem por 95% do resultado positivo acumulado"), "a frase e a conta falam do mesmo numero");
  assert.equal(faixaA.resultado, 900 + 600 + 300, "o subtotal e' a soma dos tres contratos que a frase cita");
  assert.deepEqual([s.total.resultado, s.total.faturamento, s.total.margem], [1900, 7000, 1900 / 7000]);
  assert.ok(s.total.parte !== null && Math.abs(s.total.parte - 1) < 1e-12);
  assert.deepEqual(s.fecha && [s.fecha.partes.map((p) => p.valor), s.fecha.obtido, s.fecha.esperado, s.fecha.confere], [[1900, -200], 1700, 1700, true], "positivos + negativos = resultado operacional acumulado do cartao");
  // os negativos: todos, do pior para o menos pior, e fecham com o cartao
  const p = daLeitura(l, "preocupa")?.conta;
  assert.ok(p);
  assert.deepEqual(p.linhas.map((x) => [x.id, x.resultado, x.faturamento, x.margem]), [["5", -150, 1000, -0.15], ["6", -50, 400, -0.125]]);
  assert.deepEqual([p.total.resultado, p.total.faturamento], [-200, 1400]);
  assert.ok(respostaDe(l, "preocupa").includes(`somando ${neg("R$ 200")}`), "a frase soma o mesmo que a conta");
  assert.deepEqual(p.fecha && [p.fecha.partes.map((x) => x.valor), p.fecha.obtido, p.fecha.confere], [[-200, 1900], 1700, true]);
  // se o cartao diz outra coisa a conta avisa em vez de esconder
  const torta = daLeitura(leitura({ contratos: c, ro: R(300, 1700.5, 400, 250) }), "sustenta")?.conta;
  assert.deepEqual(torta?.fecha && [torta.fecha.obtido, torta.fecha.esperado, torta.fecha.confere], [1700, 1700.5, false]);
  // um contrato so' positivo, sem negativos, sem positivos
  const unico = daLeitura(leitura({ contratos: [contratoDoRito("1", "Contrato A", 120, 1000), contratoDoRito("2", "Contrato B", -30, 300)], ro: R(0, 90, 0, 0) }), "sustenta")?.conta;
  assert.deepEqual([unico?.linhas.map((x) => x.id), unico?.total.resultado, unico?.fecha?.confere], [["1"], 120, true]);
  const soPositivos = daLeitura(leitura({ contratos: [contratoDoRito("1", "Contrato A", 120, 1000), contratoDoRito("2", "Contrato B", 80, 500)], ro: R(0, 200, 0, 0) }), "sustenta")?.conta;
  assert.deepEqual([soPositivos?.fecha?.partes.length, soPositivos?.fecha?.confere], [1, true]);
  assert.ok(!daLeitura(leitura({ contratos: [contratoDoRito("1", "Contrato A", 120, 1000)] }), "preocupa")?.conta, "sem contrato negativo nao ha conta de quem preocupa");
  assert.ok(!daLeitura(leitura({ contratos: [contratoDoRito("1", "Contrato A", -10, 1000)] }), "sustenta")?.conta, "sem contrato positivo nao ha conta de quem sustenta");
  assert.equal(contaDeQuemSustenta([], [], 0, "março"), null);
  assert.equal(contaDeQuemPreocupa([], 0, "março"), null);
  // a nota da tabela so' aparece quando ha mais contratos negativos do que a frase cita (os tres piores)
  const negativos = (n: number) => Array.from({ length: n }, (_, k) => contratoDoRito(String(k + 1), `Contrato N${k + 1}`, -(k + 1) * 10, 100));
  assert.equal(contaDeQuemPreocupa(negativos(3), -60, "março")?.nota, null, "com tres negativos a frase cita todos");
  assert.equal(contaDeQuemPreocupa(negativos(4), -100, "março")?.nota, "A frase cita os três de menor resultado; a tabela lista os 4.");
  assert.deepEqual(contaDeQuemPreocupa(negativos(4), -100, "março")?.linhas.map((x) => x.id), ["4", "3", "2", "1"], "do pior para o menos pior");
});

// ------------------------------------------------------------------------------------------------ segunda fileira de cartoes: custos, impostos e pessoal
// Os mesmos tres centros INVENTADOS de cima (911 e 912, contratos; 913, nucleo ADM). A conta que a diretoria faz com os cartoes tem que fechar ao centavo: faturamento - custos - impostos - pessoal = lucro,
// e resultado operacional - custo ADM = lucro. O lucro e o resultado vem do realizado (`realizadoDoAno`), que e' outro caminho de calculo: a igualdade prova os dois.

const OPCOES_DAS_PARTES: Opcoes[] = [LIQ, BRUTA, { liquida: true, comPessoal: false }, { liquida: false, comPessoal: false }];
const partesD = (o: Opcoes = LIQ) => partesDoAno(D_CONTRATOS, D_ADMS, MESES, 2026, o);
const tresMeses = (v: ReadonlyArray<number>): number[] => v.slice(0, 3);
const naoNulo = <T>(v: T | null | undefined): T => {
  assert.ok(v !== null && v !== undefined);
  return v;
};

test("partes do ano: custos, impostos e pessoal, cada um nos contratos e no ADM, e o total da empresa; o pessoal abre em CLT e PJ", () => {
  const p = partesD();
  assert.deepEqual([p.ano, p.liquida], [2026, true]);
  assert.deepEqual(tresMeses(p.receitaBruta), [1500, 1500, 1500]);
  assert.deepEqual(tresMeses(p.retencoes), [100, 100, 100]);
  assert.deepEqual(tresMeses(p.faturamento), [1400, 1400, 1400], "a receita liquida: 1.500 - 100");
  assert.deepEqual([tresMeses(p.custos.contratos), tresMeses(p.custos.adm), tresMeses(p.custos.total)], [[315, 315, 315], [35, 35, 35], [350, 350, 350]], "custo sem o imposto e sem o pessoal: 240 + 75 nos contratos; no ADM 250 - 15 - 200");
  const imp = naoNulo(p.impostos);
  assert.deepEqual([tresMeses(imp.contratos), tresMeses(imp.adm), tresMeses(imp.total)], [[85, 85, 85], [15, 15, 15], [100, 100, 100]]);
  const pes = naoNulo(p.pessoal);
  assert.deepEqual([tresMeses(pes.contratos), tresMeses(pes.adm), tresMeses(pes.total)], [[640, 690, 740], [200, 200, 200], [840, 890, 940]]);
  assert.deepEqual([tresMeses(naoNulo(pes.clt)), tresMeses(naoNulo(pes.pj))], [[670, 720, 770], [170, 170, 170]], "CLT + PJ = o pessoal da empresa: o timesheet e o rateio ADM so' mudam o custo de lugar");
  // os meses do ano que a API nao tem ficam em zero
  assert.ok(p.custos.total.slice(3).every((v) => v === 0) && pes.total.slice(3).every((v) => v === 0) && p.faturamento.slice(3).every((v) => v === 0));
  assert.equal(p.custos.total.length, 12);
  // o mesmo acumulado da ponte: o que a ponte mostra nos contratos e no ADM e' o que os cartoes somam
  const ponte = ponteDoAno(D_CONTRATOS, D_ADMS, D_IDX, LIQ);
  const acum = (v: ReadonlyArray<number>): number => somar(tresMeses(v));
  assert.equal(acum(p.custos.contratos), passo(ponte, "custos").valor);
  assert.equal(acum(imp.contratos), passo(ponte, "impostos").valor);
  assert.equal(acum(imp.adm), naoNulo(passo(ponte, "adm").partes)[1].valor, "os impostos da empresa no ADM");
  assert.equal(acum(pes.contratos), passo(ponte, "pessoal").valor);
  assert.equal(somar([acum(p.custos.adm), acum(pes.adm)]), naoNulo(passo(ponte, "adm").partes)[0].valor, "custos e pessoal dos nucleos");
  assert.deepEqual(naoNulo(passo(ponte, "pessoal").partes).map((x) => x.valor), [acum(naoNulo(pes.clt)) - 540, acum(naoNulo(pes.pj)) - 60], "CLT e PJ dos contratos = os da empresa menos os dos nucleos (540 e 60)");
});

test("a conta fecha ao centavo com o lucro, o resultado e o custo ADM do realizado, mes a mes e no acumulado, em todos os criterios", () => {
  let conferidas = 0;
  for (const o of OPCOES_DAS_PARTES) {
    const p = partesD(o);
    const r = realizadoDoAno(D_TODAS, MESES, 2026, o);
    const onde = `${o.liquida ? "liquida" : "bruta"}${o.comPessoal ? "" : " sem pessoal"}`;
    assert.equal(p.pessoal === null, !o.comPessoal, `${onde}: sem pessoal nao ha cartao de pessoal`);
    for (let i = 0; i < 12; i++) {
      const saidas = [p.custos.total[i], ...(p.impostos ? [p.impostos.total[i]] : []), ...(p.pessoal ? [p.pessoal.total[i]] : [])];
      assert.equal(p.faturamento[i], r.empresa.faturamento[i], `${onde} / mes ${i + 1}: o faturamento e' o do cartao`);
      assert.equal(diferencaDaConta(p.faturamento[i], saidas, r.empresa.lucro[i]), 0, `${onde} / mes ${i + 1}: faturamento - custos - impostos - pessoal = lucro`);
      const dosContratos = [p.custos.contratos[i], ...(p.impostos ? [p.impostos.contratos[i]] : []), ...(p.pessoal ? [p.pessoal.contratos[i]] : [])];
      assert.equal(diferencaDaConta(p.faturamento[i], dosContratos, r.empresa.resultado[i]), 0, `${onde} / mes ${i + 1}: faturamento - o que sai dos contratos = resultado operacional`);
      const dosNucleos = [p.custos.adm[i], ...(p.impostos ? [p.impostos.adm[i]] : []), ...(p.pessoal ? [p.pessoal.adm[i]] : [])];
      assert.equal(diferencaDaConta(r.empresa.custoAdm[i], dosNucleos, 0), 0, `${onde} / mes ${i + 1}: custos + impostos + pessoal dos nucleos = custo ADM`);
      if (p.pessoal?.clt && p.pessoal.pj) assert.equal(diferencaDaConta(p.pessoal.total[i], [p.pessoal.clt[i], p.pessoal.pj[i]], 0), 0, `${onde} / mes ${i + 1}: CLT + PJ = pessoal`);
      conferidas += 3;
    }
    // no acumulado ate cada mes (a soma dos meses, como o cartao e a conta que fecha mostram)
    for (let ate = 0; ate < 3; ate++) {
      const a = (v: ReadonlyArray<number>): number => resumirNumero(v, r.temDado, ate).acumulado;
      const saidas = [a(p.custos.total), ...(p.impostos ? [a(p.impostos.total)] : []), ...(p.pessoal ? [a(p.pessoal.total)] : [])];
      assert.equal(diferencaDaConta(a(p.faturamento), saidas, a(r.empresa.lucro)), 0, `${onde} / acumulado ate o mes ${ate + 1}`);
      conferidas += 1;
    }
  }
  assert.equal(conferidas, 4 * (12 * 3 + 3));
});

test("partes do ano: sem a linha de impostos eles ficam dentro dos custos; sem a abertura do PJ nao ha CLT e PJ; ADM com receita lancada continua fechando", () => {
  const semImpostos = partesDoAno(D_CONTRATOS.map((l) => ({ ...l, impostos: undefined })), D_ADMS.map((l) => ({ ...l, impostos: undefined })), MESES, 2026, LIQ);
  assert.equal(semImpostos.impostos, null, "sem a informacao o cartao de impostos nao existe");
  assert.deepEqual(tresMeses(semImpostos.custos.total), [450, 450, 450], "os 100 de imposto voltam para dentro dos custos: 350 + 100");
  const r = realizadoDoAno(D_TODAS, MESES, 2026, LIQ);
  assert.equal(diferencaDaConta(semImpostos.faturamento[1], [semImpostos.custos.total[1], naoNulo(semImpostos.pessoal).total[1]], r.empresa.lucro[1]), 0);
  const semAbertura = partesDoAno(D_CONTRATOS.map((l) => ({ ...l, pj: undefined })), D_ADMS.map((l) => ({ ...l, pj: undefined })), MESES, 2026, LIQ);
  const pes = naoNulo(semAbertura.pessoal);
  assert.deepEqual([pes.clt, pes.pj], [null, null], "a tela nao inventa a divisao");
  assert.deepEqual(tresMeses(pes.total), [840, 890, 940], "o valor do pessoal nao muda por causa da abertura");
  // um centro ADM com receita lancada (nao deveria): o custo ADM abate a receita e a conta continua fechando com o lucro
  const admComReceita = { ...D_ADM, receita: [10, 10, 10] };
  const p = partesDoAno(D_CONTRATOS, [admComReceita], MESES, 2026, LIQ);
  const rr = realizadoDoAno([D_A, D_B, admComReceita], MESES, 2026, LIQ);
  assert.deepEqual(tresMeses(p.custos.adm), [25, 25, 25], "250 de custo e pessoal - 10 de receita = 240; menos 15 de imposto e 200 de pessoal");
  for (let i = 0; i < 3; i++) assert.equal(diferencaDaConta(p.faturamento[i], [p.custos.total[i], naoNulo(p.impostos).total[i], naoNulo(p.pessoal).total[i]], rr.empresa.lucro[i]), 0, `mes ${i + 1}`);
  // sem os centros do ADM o escopo e' so' de contratos (area ou cliente): o ADM fica zerado e a conta fecha com o resultado operacional da area
  const area = partesDoAno([D_A], null, MESES, 2026, LIQ);
  assert.ok(area.custos.adm.every((v) => v === 0) && naoNulo(area.impostos).adm.every((v) => v === 0) && naoNulo(area.pessoal).adm.every((v) => v === 0));
  const ra = realizadoDoAno([D_A], MESES, 2026, LIQ);
  for (let i = 0; i < 3; i++) assert.equal(diferencaDaConta(area.faturamento[i], [area.custos.total[i], naoNulo(area.impostos).total[i], naoNulo(area.pessoal).total[i]], ra.areas.ENGENHARIA.resultado[i]), 0, `area / mes ${i + 1}`);
  assert.deepEqual(tresMeses(naoNulo(area.pessoal).total), [400, 450, 500]);
});

test("partes do ano sem dado: sem centros, sem meses ou num ano que a API nao tem, tudo zero e nenhum numero invalido", () => {
  const casos = [partesDoAno([], null, [], 2026, LIQ), partesDoAno([], [], MESES, 2026, LIQ), partesD(LIQ), partesDoAno(D_CONTRATOS, D_ADMS, MESES, 2027, LIQ), partesDoAno(D_CONTRATOS, D_ADMS, [], 2026, BRUTA)];
  assert.equal(casos[0].impostos, null);
  assert.equal(casos[0].pessoal, null, "sem nenhum centro com pessoal nao ha cartao");
  casos.forEach((p, k) => {
    const series = [p.receitaBruta, p.retencoes, p.faturamento, p.custos.contratos, p.custos.adm, p.custos.total, ...(p.impostos ? [p.impostos.total] : []), ...(p.pessoal ? [p.pessoal.total] : [])];
    assert.ok(series.every((s) => s.length === 12 && s.every((v) => Number.isFinite(v))), `caso ${k}: 12 meses, todos numeros`);
  });
  for (const k of [0, 1, 3, 4]) assert.ok([casos[k].faturamento, casos[k].custos.total].every((s) => s.every((v) => v === 0)), `caso ${k}: zerado`);
  assert.ok(naoNulo(casos[3].impostos).total.every((v) => v === 0), "2027: os centros tem a linha de impostos, mas nao ha mes");
});

test("a conta da diretoria em centavos inteiros: sem ruido de ponto flutuante, e um ou dois centavos de diferenca aparecem", () => {
  assert.equal(diferencaDaConta(0.3, [0.1, 0.2], 0), 0, "0,1 + 0,2 nao e' 0,30000000000000004 aqui");
  assert.equal(diferencaDaConta(100, [30.01, 20], 49.99), 0);
  assert.equal(diferencaDaConta(100, [30, 20], 49.99), 1, "sobra um centavo");
  assert.equal(diferencaDaConta(100, [30, 20], 50.02), -2, "faltam dois centavos");
  assert.equal(diferencaDaConta(0, [], 0), 0);
  assert.equal(diferencaDaConta(-50, [10], -60), 0, "resultado negativo");
});

// Custo por conta do Senior dos mesmos tres centros: o PIS fica fora (o centro tem a linha de impostos) e o que o Senior nao detalha entra em "Outros custos sem conta"
const CUSTOS_D: ContratoCusto[] = [
  custoDoCentro("911", [contaDoSenior("Aço estrutural", 9001, "G1", "Materiais", [180, 180, 180]), contaDoSenior("PIS", 165, "G9", "Impostos e taxas", [60, 60, 60]), contaDoSenior("Combustível", 9002, "G2", "Operação", [60, 60, 60], true)]),
  custoDoCentro("912", [contaDoSenior("Hospedagem", 9003, "G2", "Operação", [75, 75, 75])]),
  custoDoCentro("913", [contaDoSenior("Material de escritório", 9005, "G4", "Administrativo", [30, 30, 30])]),
];
const explicarD = (metrica: MetricaId, periodo: PeriodoDaVariacao, extra: Partial<EntradaDeExplicacao> = {}): Explicacao | null =>
  explicar({ metrica, contratos: D_CONTRATOS, adm: D_ADMS, custos: CUSTOS_D, meses: MESES, tipo: "todos", opcoes: LIQ, periodo, ...extra });

test("explicar os custos (empresa): sem impostos e sem pessoal, por centro, por tipo de custo e por conta, fechando com o cartao", () => {
  const ex = explicarD("custos", P_ACUM);
  assert.ok(ex);
  assert.deepEqual([ex.atual, ex.sentido], [1050, "menor"]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.rotulo, d.fecha]), [["centro", "Por centro (contratos e núcleos ADM)", true], ["tipo", "Por tipo de custo", true], ["conta", "Por conta", true]]);
  assert.deepEqual(dimensao(ex, "centro").lista.itens.map((i) => [i.id, i.atual]).sort(), [["911", 720], ["912", 225], ["913", 105]], "240, 75 e 35 por mes, sem o imposto");
  const tipos: Record<string, number> = {};
  for (const i of dimensao(ex, "tipo").lista.itens) tipos[i.rotulo] = i.atual;
  assert.deepEqual(tipos, { Materiais: 540, "Operação": 405, Administrativo: 90, "Outros custos sem conta no Senior": 15 });
  assert.ok(dimensao(ex, "conta").lista.itens.every((i) => i.id !== `cod:${165}` && !i.id.startsWith("pseudo:") || i.id === ID_RESIDUO), "nem o PIS, nem o imposto da empresa, nem o pessoal estao nas contas");
  assert.ok(!dimensao(ex, "tipo").lista.itens.some((i) => i.id === `grupo:${ID_IMPOSTOS}` || i.id === `grupo:${ID_PESSOAL}`));
  // fevereiro contra janeiro: tudo igual, e a variacao tambem fecha
  const fev = explicarD("custos", P_FEV);
  assert.ok(fev);
  assert.deepEqual([fev.atual, fev.base, fev.delta], [350, 350, 0]);
  assert.ok(fev.dimensoes.every((d) => d.fecha));
  // area ou cliente: so' os contratos; sem centros nao ha o que abrir
  const area = explicarD("custos", P_ACUM, { adm: null });
  assert.ok(area);
  assert.deepEqual([area.atual, dimensao(area, "centro").rotulo], [945, "Por contrato"]);
  assert.equal(explicarD("custos", P_ACUM, { contratos: [], adm: null }), null);
  // sem a linha de impostos os impostos ficam dentro dos custos e o numero e' o custo inteiro dos centros
  const semLinha = explicarD("custos", P_ACUM, { contratos: D_CONTRATOS.map((l) => ({ ...l, impostos: undefined })), adm: D_ADMS.map((l) => ({ ...l, impostos: undefined })) });
  assert.ok(semLinha);
  assert.equal(semLinha.atual, 1350);
  assert.ok(semLinha.dimensoes.every((d) => d.fecha), "e as listas continuam fechando");
});

test("explicar os impostos (empresa): os dos contratos mais os da empresa no ADM; o quadro mostra tambem os retidos e marca as duas linhas que somam o numero", () => {
  const ex = explicarD("impostosTotal", P_ACUM);
  assert.ok(ex && ex.quadro);
  assert.deepEqual([ex.atual, ex.sentido], [300, "menor"]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.fecha]), [["centro", true]]);
  assert.deepEqual(dimensao(ex, "centro").lista.itens.map((i) => [i.id, i.atual]).sort(), [["911", 180], ["912", 75], ["913", 45]]);
  assert.deepEqual(ex.quadro.linhas.map((l) => [l.id, l.atual, l.esteNumero]), [["retidos", 300, false], ["contratos", 255, true], ["empresa", 45, true]]);
  assert.deepEqual([ex.quadro.total.rotulo, ex.quadro.total.atual, ex.quadro.total.esteNumero], ["Total de impostos", 600, false]);
  assert.equal(somaCentavos([255, 45]), Math.round(naoNulo(ex.atual) * 100), "as duas linhas marcadas somam o numero do cartao");
  // o numero dos contratos (o passo da ponte) continua abrindo o que sempre abriu
  const dosContratos = explicarD("impostos", P_ACUM);
  assert.ok(dosContratos && dosContratos.quadro);
  assert.deepEqual([dosContratos.atual, dosContratos.quadro.linhas.map((l) => l.esteNumero)], [255, [false, true, false]]);
  // area ou cliente: so' os contratos
  const area = explicarD("impostosTotal", P_ACUM, { adm: null });
  assert.ok(area && area.quadro);
  assert.deepEqual([area.atual, area.quadro.linhas.map((l) => l.id)], [255, ["retidos", "contratos"]]);
  assert.equal(explicarD("impostosTotal", P_ACUM, { contratos: [ENG, AMB], adm: [ADM] }), null, "sem a linha de impostos nao ha o que explicar");
  assert.equal(explicarD("impostosTotal", P_ACUM, { contratos: [], adm: null }), null);
});

test("explicar o pessoal (empresa): CLT e PJ juntos, nos contratos e nos nucleos; o total do quadro e' o numero do cartao", () => {
  const ex = explicarD("pessoalTotal", P_ACUM);
  assert.ok(ex && ex.quadro);
  assert.deepEqual([ex.atual, ex.sentido], [2670, "menor"]);
  assert.deepEqual(ex.dimensoes.map((d) => [d.id, d.rotulo, d.fecha]), [["vinculo", "CLT e PJ", true], ["centro", "Por centro (contratos e núcleos ADM)", true]]);
  assert.deepEqual(dimensao(ex, "vinculo").lista.itens.map((i) => [i.id, i.atual]), [[ID_CLT, 2160], [ID_PJ, 510]]);
  assert.deepEqual(dimensao(ex, "centro").lista.itens.map((i) => [i.id, i.atual]).sort(), [["911", 1350], ["912", 720], ["913", 600]]);
  assert.deepEqual(ex.quadro.linhas.map((l) => [l.id, l.atual, l.esteNumero]), [["contratos", 2070, false], ["nucleos", 600, false]]);
  assert.deepEqual([ex.quadro.total.rotulo, ex.quadro.total.atual, ex.quadro.total.esteNumero, ex.quadro.total.partes.map((x) => x.valor)], ["Pessoal da empresa", 2670, true, [2160, 510]]);
  assert.equal(ex.quadro.total.atual, ex.atual, "o total do quadro e' o numero da gaveta");
  // o pessoal dos contratos (o passo da ponte) continua sendo o numero dos contratos
  assert.equal(explicarD("pessoal", P_ACUM)?.atual, 2070);
  // fevereiro contra janeiro
  const fev = explicarD("pessoalTotal", P_FEV);
  assert.ok(fev);
  assert.deepEqual([fev.atual, fev.base, fev.delta], [890, 840, 50]);
  // area ou cliente: so' os contratos e sem quadro; sem pessoal, sem a abertura do PJ e sem centros
  const area = explicarD("pessoalTotal", P_ACUM, { adm: null });
  assert.ok(area);
  assert.deepEqual([area.atual, area.quadro], [2070, null]);
  assert.equal(explicarD("pessoalTotal", P_ACUM, { opcoes: { liquida: true, comPessoal: false } }), null);
  assert.deepEqual(explicarD("pessoalTotal", P_ACUM, { contratos: D_CONTRATOS.map((l) => ({ ...l, pj: undefined })), adm: D_ADMS.map((l) => ({ ...l, pj: undefined })) })?.dimensoes.map((d) => d.id), ["centro"]);
  assert.equal(explicarD("pessoalTotal", P_ACUM, { contratos: [], adm: null }), null);
});

test("detalhe do pessoal da empresa: o CLT e o PJ abrem em contratos e nucleos, e cada centro abre em CLT e PJ; cada lista fecha com a linha que abre", () => {
  const det = (dimId: DimensaoDaExplicacao["id"], itemId: string, extra: Partial<Parameters<typeof detalheDaComposicao>[0]> = {}) =>
    detalheDaComposicao({ metrica: "pessoalTotal", dimId, itemId, contratos: D_CONTRATOS, adm: D_ADMS, periodo: P_ACUM, opcoes: LIQ, ...extra });
  const valores = (d: ReturnType<typeof det>) => (d ? [d.rotulo, d.itens.map((i) => [i.id, i.atual])] : null);
  assert.deepEqual(valores(det("vinculo", ID_CLT)), ["Onde está", [[`${ID_CLT}|contratos`, 1620], [`${ID_CLT}|nucleos`, 540]]]);
  assert.deepEqual(valores(det("vinculo", ID_PJ)), ["Onde está", [[`${ID_PJ}|contratos`, 450], [`${ID_PJ}|nucleos`, 60]]]);
  assert.deepEqual(valores(det("centro", "913")), ["CLT e PJ", [["913|clt", 540], ["913|pj", 60]]]);
  assert.deepEqual(valores(det("centro", "911")), ["CLT e PJ", [["911|clt", 1100], ["911|pj", 250]]]);
  assert.equal(det("centro", "999"), null);
  assert.equal(det("vinculo", "pessoal:nao-existe"), null);
  assert.equal(det("centro", "913", { adm: null }), null, "numa area o nucleo ADM nao esta no escopo");
  assert.deepEqual(valores(det("vinculo", ID_CLT, { adm: null })), ["Onde está", [[`${ID_CLT}|contratos`, 1620]]], "sem ADM so' ha os contratos");
  for (const clt of [det("vinculo", ID_CLT), det("vinculo", ID_PJ)]) assert.ok(clt && clt.itens.length === 2);
  assert.equal(somaCentavos(naoNulo(det("vinculo", ID_CLT)).itens.map((i) => i.atual)), 216000, "contratos + nucleos = o CLT da empresa");
});

test("o numero do cartao e o da gaveta sao o mesmo: custos, impostos e pessoal em todos os periodos e criterios, e toda abertura fecha", () => {
  const periodos: PeriodoDaVariacao[] = [P_FEV, P_MAR, P_ACUM, umPeriodo(periodoDoMes(MESES, "2026-03", "media", ""))];
  let conferidas = 0;
  for (const periodo of periodos) for (const o of OPCOES_DAS_PARTES) for (const tipo of ["todos", "proprio", "reembolsavel"] as const) for (const custos of [CUSTOS_D, []]) {
    const p = partesD(o);
    const doPeriodo = (v: ReadonlyArray<number>): number => somaCentavos(periodo.atual.map((i) => v[i] ?? 0)) / 100;
    const onde = `${periodo.comparador} / ${o.liquida ? "liquida" : "bruta"}${o.comPessoal ? "" : " sem pessoal"} / ${tipo} / ${custos.length ? "com contas" : "sem contas"}`;
    const casos: [MetricaId, number | null][] = [["custos", doPeriodo(p.custos.total)], ["impostosTotal", p.impostos ? doPeriodo(p.impostos.total) : null], ["pessoalTotal", p.pessoal ? doPeriodo(p.pessoal.total) : null]];
    for (const [metrica, esperado] of casos) {
      const ex = explicar({ metrica, contratos: D_CONTRATOS, adm: D_ADMS, custos, meses: MESES, tipo, opcoes: o, periodo });
      if (esperado === null) { assert.equal(ex, null, `${onde} / ${metrica}: sem o que explicar`); continue; }
      assert.ok(ex, `${onde} / ${metrica} existe`);
      assert.equal(ex.atual, esperado, `${onde} / ${metrica}: o numero da gaveta e' o do cartao`);
      for (const d of ex.dimensoes) { assert.ok(d.fecha, `${onde} / ${metrica} / ${d.id}: a soma da abertura e' o numero`); conferidas++; }
      if (ex.quadro) {
        assert.equal(somaCentavos(ex.quadro.linhas.map((l) => l.atual)), Math.round(ex.quadro.total.atual * 100), `${onde} / ${metrica}: as linhas do quadro somam o total`);
        const marcadas = ex.quadro.linhas.filter((l) => l.esteNumero).map((l) => l.atual);
        if (metrica === "impostosTotal") assert.equal(somaCentavos(marcadas), Math.round(ex.atual * 100), `${onde}: as linhas marcadas somam o numero do cartao`);
        else assert.equal(ex.quadro.total.atual, ex.atual, `${onde}: o total do quadro e' o numero do cartao`);
        conferidas++;
      }
    }
  }
  assert.ok(conferidas > 0);
});


// ------------------------------------------------------------------------------------------------ receita bruta: as retencoes entram em Impostos (22/12/2026)
// Dados INVENTADOS. O resultado operacional comeca sempre na receita liquida: na receita bruta do Rito as retencoes (impostos que o cliente retem nas notas) passam a ser parte dos impostos, e
// faturamento - custos - impostos - pessoal da o mesmo resultado nas duas receitas. O faturamento e' notas fiscais + notas de debito + o medido ainda sem nota.

const rbConta = (nome: string, valores: number[]) => ({
  contaFinanceira: nome, total: valores.reduce((a, b) => a + b, 0), codigo: 100, grupoCodigo: "g", grupoNome: "Grupo", reembolsavel: false, inativa: false,
  meses: valores.map((valor, i) => ({ competencia: `2026-0${i + 1}-01T00:00:00.000Z`, valor })),
});
const rbCusto = (codccu: string, contas: ReturnType<typeof rbConta>[]) => ({ codccu, contrato: `${codccu} - X`, nome: `Centro ${codccu}`, teamId: null, teamName: null, projectName: null, totalGeral: 0, ultimaCompetencia: null, contas }) as unknown as ContratoCusto;
const rbCentro = (codccu: string, tipo: FichaDoCentro["tipo"], area: Area, s: { nf: number[]; nd: number[]; semNota: number[]; retencoes: number[]; pessoal: number[]; rateado: number[]; lancado: number[] }): CentroDaApi => ({
  ...ficha(codccu, tipo, area),
  receita: s.nf.map((v, i) => v + s.nd[i] + s.semNota[i]), retencoes: s.retencoes, semNota: s.semNota, nf: s.nf, nd: s.nd, pessoal: s.pessoal,
  impostosEmpresa: { pagamento: { lancado: s.lancado, rateado: s.rateado } },
});
const RB_CENTROS: CentroDaApi[] = [
  rbCentro("921", "CONTRATO", "ENGENHARIA", { nf: [900, 1800, 600], nd: [50, 0, 40], semNota: [50, 200, 0], retencoes: [90, 180, 60], pessoal: [100, 100, 100], rateado: [20, 30, 10], lancado: [0, 0, 0] }),
  rbCentro("922", "CONTRATO", "AMBIENTAL", { nf: [400, 0, 0], nd: [0, 100, 0], semNota: [0, 0, 300], retencoes: [40, 0, 0], pessoal: [50, 50, 50], rateado: [10, 10, 10], lancado: [0, 0, 0] }),
  rbCentro("923", "ADMINISTRATIVO", "ADMINISTRATIVO", { nf: [0, 0, 0], nd: [0, 0, 0], semNota: [0, 0, 0], retencoes: [0, 0, 0], pessoal: [130, 130, 130], rateado: [0, 0, 0], lancado: [30, 40, 20] }),
];
const RB_CUSTOS = [rbCusto("921", [rbConta("Combustivel", [200, 300, 100])]), rbCusto("922", [rbConta("Aluguel", [50, 50, 50])]), rbCusto("923", [rbConta("Escritorio", [80, 80, 80])])];
const rbLinhas = (bruta: boolean) => montarLinhas(RB_CENTROS, RB_CUSTOS, MESES, { base: "pagamento", tipo: "todos", retencoesComoImposto: bruta });
const RB_LIQ = rbLinhas(false);
const RB_BRUTA = rbLinhas(true);
const rbContratos = (ls: ReadonlyArray<LinhaDoResultado>) => ls.filter((l) => l.tipo === "CONTRATO");
const rbAdm = (ls: ReadonlyArray<LinhaDoResultado>) => ls.filter((l) => l.tipo === "ADMINISTRATIVO");
const RB_IDX = [0, 1, 2];
const cent = (v: number): number => Math.round(v * 100) / 100;

test("receita bruta do Rito: a retencao entra no custo e nos impostos de cada centro e o resultado operacional e o lucro ficam iguais aos da receita liquida", () => {
  assert.deepEqual(montarLinhas(RB_CENTROS, RB_CUSTOS, MESES, { base: "pagamento", tipo: "todos", retencoesComoImposto: false }), RB_LIQ, "desligado = como era");
  assert.deepEqual(montarLinhas(RB_CENTROS, RB_CUSTOS, MESES, { base: "pagamento", tipo: "todos" }), RB_LIQ, "sem a opcao = como era");
  assert.ok(RB_LIQ.every((l) => l.retencoesNosImpostos === undefined), "sem a opcao nenhum centro e' marcado");
  assert.ok(RB_BRUTA.every((l) => l.retencoesNosImpostos === true));
  RB_BRUTA.forEach((b, k) => {
    const l = RB_LIQ[k];
    assert.deepEqual(b.custo, l.custo.map((v, i) => cent(v + l.retencoes[i])), `${b.codccu}: custo + retencoes`);
    assert.deepEqual(b.impostos, (l.impostos ?? []).map((v, i) => cent(v + l.retencoes[i])), `${b.codccu}: impostos + retencoes`);
    assert.deepEqual([b.receita, b.retencoes, b.pessoal], [l.receita, l.retencoes, l.pessoal], "a receita, as retencoes e o pessoal nao mudam");
  });
  const roLiq = resumir(rbContratos(RB_LIQ), RB_IDX, LIQ);
  const roBruta = resumir(rbContratos(RB_BRUTA), RB_IDX, BRUTA);
  assert.deepEqual([roLiq.receita, roLiq.retencoes, roLiq.base, roLiq.resultado], [4440, 370, 4070, 2780]);
  assert.deepEqual([roBruta.receita, roBruta.base, roBruta.resultado], [4440, 4440, 2780], "o resultado operacional e' o mesmo: so' o faturamento mostrado muda");
  assert.equal(resumir(RB_LIQ, RB_IDX, LIQ).resultado, 2240);
  assert.equal(resumir(RB_BRUTA, RB_IDX, BRUTA).resultado, 2240, "o lucro tambem");
  for (const i of RB_IDX) assert.equal(resumir(RB_BRUTA, [i], BRUTA).resultado, resumir(RB_LIQ, [i], LIQ).resultado, `mes ${i + 1}`);
  // so' o centro que tem retencao muda; o ADM (sem receita) fica como estava
  assert.deepEqual(RB_BRUTA[2].custo, RB_LIQ[2].custo);
});

test("receita bruta do Rito: o cartao de Impostos leva as retencoes, os Custos nao mudam e a conta fecha ao centavo nas duas receitas", () => {
  const liq = partesDoAno(rbContratos(RB_LIQ), rbAdm(RB_LIQ), MESES, 2026, LIQ);
  const bruta = partesDoAno(rbContratos(RB_BRUTA), rbAdm(RB_BRUTA), MESES, 2026, BRUTA);
  const tres = (v: ReadonlyArray<number>) => v.slice(0, 3);
  assert.equal(liq.retidos, null, "na receita liquida as retencoes ja saem do faturamento");
  assert.deepEqual(tres(bruta.retidos!.contratos), [130, 180, 60]);
  assert.deepEqual(tres(bruta.retidos!.total), [130, 180, 60]);
  assert.deepEqual(tres(liq.impostos!.contratos), [30, 40, 20]);
  assert.deepEqual(tres(bruta.impostos!.contratos), [160, 220, 80], "impostos dos contratos + retencoes");
  assert.deepEqual(tres(bruta.impostos!.contratos).map((v, i) => cent(v - bruta.retidos!.contratos[i])), tres(liq.impostos!.contratos), "tirando as retencoes sobram os impostos de antes");
  assert.deepEqual(tres(bruta.custos.total), tres(liq.custos.total), "os custos de fornecedores e da operacao nao mudam");
  assert.deepEqual(tres(bruta.pessoal!.total), tres(liq.pessoal!.total));
  assert.deepEqual(tres(liq.faturamento), [1270, 1920, 880]);
  assert.deepEqual(tres(bruta.faturamento), [1400, 2100, 940]);
  for (const [nome, p, ls, o] of [["liquida", liq, RB_LIQ, LIQ], ["bruta", bruta, RB_BRUTA, BRUTA]] as const) {
    for (const i of RB_IDX) {
      const ro = resumir(rbContratos(ls), [i], o).resultado;
      assert.equal(diferencaDaConta(p.faturamento[i], [p.custos.contratos[i], p.impostos!.contratos[i], p.pessoal!.contratos[i]], ro), 0, `${nome}, mes ${i + 1}: resultado operacional`);
      const lucro = resumir(ls, [i], o).resultado;
      assert.equal(diferencaDaConta(p.faturamento[i], [p.custos.total[i], p.impostos!.total[i], p.pessoal!.total[i]], lucro), 0, `${nome}, mes ${i + 1}: lucro`);
    }
  }
});

test("receita bruta do Rito: a abertura do faturamento (notas fiscais, notas de debito e medido sem nota) fecha com a receita bruta; sem a abertura da API ou com ela quebrada, nada e' mostrado", () => {
  for (const [ls, o] of [[RB_LIQ, LIQ], [RB_BRUTA, BRUTA]] as const) {
    const p = partesDoAno(rbContratos(ls), rbAdm(ls), MESES, 2026, o);
    assert.deepEqual(tresPrimeiros(p.composicaoDaReceita!.notasFiscais), [1300, 1800, 600]);
    assert.deepEqual(tresPrimeiros(p.composicaoDaReceita!.notasDeDebito), [50, 100, 40]);
    assert.deepEqual(tresPrimeiros(p.composicaoDaReceita!.semNota), [50, 200, 300]);
    for (const i of RB_IDX) assert.equal(cent(p.composicaoDaReceita!.notasFiscais[i] + p.composicaoDaReceita!.notasDeDebito[i] + p.composicaoDaReceita!.semNota[i]), p.receitaBruta[i], "as tres partes somam a receita bruta");
  }
  const [a, b] = rbContratos(RB_BRUTA);
  const semAbertura = [{ ...a, nf: undefined, nd: undefined }, { ...b, nf: undefined, nd: undefined }];
  assert.equal(partesDoAno(semAbertura, null, MESES, 2026, BRUTA).composicaoDaReceita, null, "sem as notas da API nao ha abertura");
  assert.equal(partesDoAno([{ ...a, nf: [1, 1, 1] }, b], null, MESES, 2026, BRUTA).composicaoDaReceita, null, "uma abertura que nao fecha com a receita nao aparece");
  const soma = somarSeries([a, b], 3);
  assert.deepEqual([soma.nf, soma.nd, soma.retencoesNosImpostos], [[1300, 1800, 600], [50, 100, 40], true]);
  assert.equal("nf" in somarSeries(semAbertura, 3), false, "a soma tambem nao inventa a abertura");
  const junta = juntarCentros([{ ...a, codccu: "210" }, { ...b, codccu: "230" }])[0];
  assert.deepEqual([junta.nf, junta.retencoesNosImpostos], [[1300, 1800, 600], true], "210 + 230 juntos levam a abertura e a marca");
});
const tresPrimeiros = (v: ReadonlyArray<number>) => v.slice(0, 3);

test("receita bruta do Rito: a ponte, a composicao e a natureza mostram a retencao dentro dos impostos e fecham no mesmo resultado da receita liquida", () => {
  const ponteL = ponteDoAno(rbContratos(RB_LIQ), rbAdm(RB_LIQ), RB_IDX, LIQ);
  const ponteB = ponteDoAno(rbContratos(RB_BRUTA), rbAdm(RB_BRUTA), RB_IDX, BRUTA);
  assert.deepEqual(ponteB.map((x) => x.id), ["receita", "custos", "impostos", "pessoal", "resultado", "adm", "lucro"]);
  assert.equal(passo(ponteB, "impostos").valor, 460);
  assert.equal(passo(ponteB, "impostos").rotulo, "Impostos");
  assert.deepEqual(passo(ponteB, "impostos").partes?.map((x) => [x.rotulo, x.valor]), [["Retenções nas notas", 370], ["Impostos dos contratos", 90]], "cada coisa no seu lugar e a soma e' o passo");
  assert.equal(passo(ponteL, "impostos").rotulo, "Impostos dos contratos");
  assert.equal(passo(ponteL, "impostos").partes, undefined, "na liquida o passo e' so' os impostos dos contratos");
  assert.equal(passo(ponteB, "custos").valor, passo(ponteL, "custos").valor);
  for (const id of ["resultado", "adm", "lucro"] as const) assert.equal(passo(ponteB, id).valor, passo(ponteL, id).valor, id);
  assert.equal(passo(ponteB, "receita").valor - passo(ponteB, "custos").valor - passo(ponteB, "impostos").valor - passo(ponteB, "pessoal").valor, passo(ponteB, "resultado").valor, "faturamento - custos - impostos - pessoal = resultado");

  const comp = (ls: ReadonlyArray<LinhaDoResultado>, o: Opcoes) => montarComposicao({ linhas: rbContratos(ls), contratos: [], meses: MESES, tipo: "todos", opcoes: o, periodos: [RB_IDX] });
  const cB = comp(RB_BRUTA, BRUTA);
  const cL = comp(RB_LIQ, LIQ);
  const v = (c: ReturnType<typeof comp>, id: string) => c.linhas.find((l) => l.id === id)?.valores[0];
  assert.equal(v(cL, "retidos"), undefined, "na liquida nao ha linha de retidos");
  assert.deepEqual(["receita", "custos", "retidos", "impostos", "pessoal", "resultado"].map((id) => v(cB, id)), [4440, 750, 370, 90, 450, 2780]);
  assert.equal(cent((v(cB, "receita") as number) - (v(cB, "custos") as number) - (v(cB, "retidos") as number) - (v(cB, "impostos") as number) - (v(cB, "pessoal") as number)), v(cB, "resultado"), "as linhas fecham no resultado");
  assert.equal(v(cB, "resultado"), v(cL, "resultado"));

  const per = periodoAcumulado(MESES, "2026-03")!;
  const nat = (ls: ReadonlyArray<LinhaDoResultado>, o: Opcoes) => listaDaNatureza(rbContratos(ls), null, per, o);
  const imp = nat(RB_BRUTA, BRUTA).itens.find((i) => i.id === "natureza:impostos")!;
  assert.deepEqual([imp.rotulo, imp.atual], ["(−) Impostos (retenções das notas + dos contratos)", -460]);
  assert.equal(nat(RB_BRUTA, BRUTA).total.atual, 2780, "a natureza fecha no resultado operacional");
  assert.equal(nat(RB_LIQ, LIQ).total.atual, 2780);
});

test("receita bruta do Rito: o quadro do faturamento abre notas fiscais, notas de debito e medido sem nota (retencoes so' na liquida) e o quadro dos impostos nao conta a retencao duas vezes", () => {
  const per = periodoAcumulado(MESES, "2026-03")!;
  const ex = (metrica: MetricaId, ls: ReadonlyArray<LinhaDoResultado>, o: Opcoes) => explicar({ metrica, contratos: rbContratos(ls), adm: null, custos: [], meses: MESES, tipo: "todos", opcoes: o, periodo: per })!;
  const fatB = ex("fat", RB_BRUTA, BRUTA);
  assert.deepEqual(fatB.quadro!.linhas.map((l) => [l.id, l.atual]), [["nf", 3700], ["nd", 190], ["sem-nota", 550]]);
  assert.deepEqual([fatB.quadro!.total.atual, fatB.quadro!.total.esteNumero, fatB.atual], [4440, true, 4440]);
  const fatL = ex("fat", RB_LIQ, LIQ);
  assert.deepEqual(fatL.quadro!.linhas.map((l) => [l.id, l.atual]), [["nf", 3700], ["nd", 190], ["sem-nota", 550], ["retencoes", -370]]);
  assert.deepEqual([fatL.quadro!.total.atual, fatL.atual], [4070, 4070], "o quadro fecha com o numero do cartao");
  assert.equal(explicar({ metrica: "fat", contratos: [{ ...rbContratos(RB_BRUTA)[0], nf: [1, 1, 1] }, rbContratos(RB_BRUTA)[1]], adm: null, custos: [], meses: MESES, tipo: "todos", opcoes: BRUTA, periodo: per })!.quadro, null, "abertura que nao fecha: sem quadro");

  const impB = ex("impostos", RB_BRUTA, BRUTA);
  assert.equal(impB.atual, 460, "o cartao de impostos na bruta leva as retencoes");
  assert.deepEqual(impB.quadro!.linhas.map((l) => [l.id, l.atual, l.esteNumero]), [["retidos", 370, true], ["contratos", 90, true]], "as retencoes saem dos impostos dos contratos: nao contam duas vezes");
  assert.equal(impB.quadro!.total.atual, 460);
  const impL = ex("impostos", RB_LIQ, LIQ);
  assert.equal(impL.atual, 90);
  assert.deepEqual(impL.quadro!.linhas.map((l) => [l.id, l.atual, l.esteNumero]), [["retidos", 370, false], ["contratos", 90, true]]);
  assert.equal(impL.quadro!.total.atual, 460, "o total de impostos (retidos + contratos) e' o mesmo nas duas receitas");
  // a frase do total diz qual numero e' o da tela: na bruta o total E' o numero; na liquida o numero da tela nao leva as retencoes e a frase avisa
  assert.deepEqual([impB.quadro!.total.esteNumero, impB.quadro!.total.sub], [true, "retenções + contratos: é o número desta tela"]);
  assert.deepEqual([impL.quadro!.total.esteNumero, impL.quadro!.total.sub], [false, "retenções + contratos. O número desta tela não leva as retenções: na receita líquida elas já saíram do faturamento"]);
  const empB = explicar({ metrica: "impostosTotal", contratos: rbContratos(RB_BRUTA), adm: rbAdm(RB_BRUTA), custos: [], meses: MESES, tipo: "todos", opcoes: BRUTA, periodo: periodoAcumulado(MESES, "2026-03")! })!;
  assert.deepEqual([empB.quadro!.total.esteNumero, empB.quadro!.total.sub], [true, "retenções + contratos + empresa: é o número desta tela"]);
  // a gaveta por contrato soma o numero do cartao nas duas receitas
  for (const [ls, o] of [[RB_LIQ, LIQ], [RB_BRUTA, BRUTA]] as const) for (const m of ["fat", "ro", "impostos", "custos"] as const) {
    const e = ex(m, ls, o);
    for (const d of e.dimensoes) assert.ok(d.fecha, `${m} / ${d.id}: a soma da abertura e' o numero`);
  }
});

// ------------------------------------------------------------------------------------------------ cada linha do quadro abre centro a centro (22/12/2026)
// Dados INVENTADOS. Clicar numa parte (retencoes, notas fiscais, impostos dos contratos...) abre o demonstrativo dela: os contratos que a formam, somando ao centavo o valor da linha.

test("ajustar centavos com alvo: a soma dos arredondados e' exatamente o alvo pedido, para mais ou para menos, e sem alvo nada muda", () => {
  const v = [0.333, 0.333, 0.333];
  assert.equal(ajustarCentavos(v).total, 100);
  assert.equal(somaCentavos(ajustarCentavos(v, 101).centavos.map((c) => c / 100)), 101, "um centavo a mais que o arredondamento");
  const menos = ajustarCentavos(v, 99);
  assert.equal(menos.centavos.reduce((s, c) => s + c, 0), 99, "um centavo a menos");
  assert.ok(menos.centavos.every((c) => c >= 32 && c <= 34), "cada parte continua a um centavo do valor dela");
  assert.equal(ajustarCentavos(v, 98).centavos.reduce((s, c) => s + c, 0), 98, "dois centavos a menos");
  assert.deepEqual(ajustarCentavos([1.005, 2.5, 0.001]), ajustarCentavos([1.005, 2.5, 0.001], undefined), "sem alvo: o mesmo de sempre");
  assert.deepEqual(ajustarCentavos([], 0).centavos, [], "lista vazia nao quebra");
});

test("quadros: cada linha abre contrato a contrato e o que abre soma, ao centavo, o valor da linha (faturamento, impostos e pessoal; receita liquida e bruta; acumulado, mes anterior e media)", () => {
  const pers = [periodoAcumulado(MESES, "2026-03")!, periodoDoMes(MESES, "2026-03", "anterior", "2026-12")!, periodoDoMes(MESES, "2026-03", "media", "2026-12")!];
  let conferidas = 0;
  const comBase: string[] = [];
  for (const [ls, o] of [[RB_LIQ, LIQ], [RB_BRUTA, BRUTA]] as const) {
    for (const per of pers) {
      for (const m of ["fat", "impostos", "impostosTotal", "pessoalTotal"] as const) {
        const ex = explicar({ metrica: m, contratos: rbContratos(ls), adm: rbAdm(ls), custos: [], meses: MESES, tipo: "todos", opcoes: o, periodo: per });
        for (const l of ex?.quadro?.linhas ?? []) {
          if (!l.detalhe) continue;
          const onde = `${m}/${l.id} (${o.liquida ? "liquida" : "bruta"}, ${per.comparador ?? "acumulado"})`;
          assert.equal(somaCentavos(l.detalhe.itens.map((i) => i.atual)), Math.round(l.atual * 100), `${onde}: o que abre soma a linha`);
          if (l.base !== null) { assert.equal(somaCentavos(l.detalhe.itens.map((i) => i.base ?? 0)), Math.round(l.base * 100), `${onde}: e a base tambem`); comBase.push(onde); }
          else assert.ok(l.detalhe.itens.every((i) => i.base === null), `${onde}: sem comparacao os itens nao inventam base`);
          assert.ok(l.detalhe.itens.every((i) => i.codccu !== null), `${onde}: cada item e' um centro e abre o contrato`);
          conferidas++;
        }
      }
    }
  }
  assert.ok(conferidas >= 50, `linhas conferidas: ${conferidas}`);
  assert.ok(comBase.length >= 30, "a comparacao com o mes anterior e com a media tambem fecha");
  // o que cada linha abre, com os numeros do exemplo: as retencoes (370) estao nos dois contratos que tem nota fiscal retida
  const per = pers[0];
  const imp = explicar({ metrica: "impostosTotal", contratos: rbContratos(RB_BRUTA), adm: rbAdm(RB_BRUTA), custos: [], meses: MESES, tipo: "todos", opcoes: BRUTA, periodo: per })!;
  const retidos = imp.quadro!.linhas.find((l) => l.id === "retidos")!;
  assert.deepEqual([retidos.rotulo, retidos.atual, retidos.esteNumero, retidos.detalhe?.rotulo], ["Retenções nas notas", 370, true, "Quais contratos"]);
  assert.deepEqual(retidos.detalhe!.itens.map((i) => [i.codccu, i.atual]), [["921", 330], ["922", 40]]);
  const contratosLinha = imp.quadro!.linhas.find((l) => l.id === "contratos")!;
  assert.deepEqual(contratosLinha.detalhe!.itens.map((i) => [i.codccu, i.atual]), [["921", 60], ["922", 30]], "os impostos dos contratos nao levam a retencao de novo");
  const fat = explicar({ metrica: "fat", contratos: rbContratos(RB_LIQ), adm: null, custos: [], meses: MESES, tipo: "todos", opcoes: LIQ, periodo: per })!;
  const ret = fat.quadro!.linhas.find((l) => l.id === "retencoes")!;
  assert.deepEqual(ret.detalhe!.itens.map((i) => [i.codccu, i.atual]), [["921", -330], ["922", -40]], "a retencao abre por contrato, com o sinal de menos da receita liquida");
  assert.deepEqual(fat.quadro!.linhas.find((l) => l.id === "nd")!.detalhe!.itens.map((i) => [i.codccu, i.atual]), [["921", 90], ["922", 100]], "a nota de debito abre por contrato");
});

test("quadros: com centavos soltos o que abre a linha continua somando o valor ARREDONDADO dela (a linha pode ter levado ou perdido um centavo no ajuste do quadro)", () => {
  const mini = (codccu: string) => rbCentro(codccu, "CONTRATO", "ENGENHARIA", { nf: [0.004, 0.004, 0.004], nd: [0.004, 0.004, 0.004], semNota: [0.004, 0.004, 0.004], retencoes: [0, 0, 0], pessoal: [0, 0, 0], rateado: [0, 0, 0], lancado: [0, 0, 0] });
  const ls = montarLinhas([mini("941"), mini("942"), mini("943")], [], MESES, { base: "pagamento", tipo: "todos", retencoesComoImposto: true });
  const ex = explicar({ metrica: "fat", contratos: ls, adm: null, custos: [], meses: MESES, tipo: "todos", opcoes: BRUTA, periodo: periodoAcumulado(MESES, "2026-03")! })!;
  const linhas = ex.quadro!.linhas;
  assert.deepEqual(linhas.map((l) => Math.round(l.atual * 100)).sort((a, b) => a - b), [3, 4, 4], "o ajuste do quadro leva dois centavos a mais para duas das tres linhas");
  for (const l of linhas) {
    assert.equal(somaCentavos(l.detalhe!.itens.map((i) => i.atual)), Math.round(l.atual * 100), `${l.id}: os tres contratos somam o que a linha mostra`);
  }
  assert.equal(somaCentavos(linhas.map((l) => l.atual)), Math.round(ex.quadro!.total.atual * 100), "e as linhas continuam somando o total");
  // sem o que abrir (nenhum contrato tem retencao) a linha nao ganha botao: nada de lista vazia
  const semRet = explicar({ metrica: "impostos", contratos: ls, adm: null, custos: [], meses: MESES, tipo: "todos", opcoes: BRUTA, periodo: periodoAcumulado(MESES, "2026-03")! });
  assert.ok(semRet, "os impostos existem");
  const semRetidos = semRet.quadro?.linhas.find((l) => l.id === "retidos");
  assert.ok(semRetidos, "a linha das retencoes continua no quadro");
  assert.equal(semRetidos.detalhe, undefined);
});