import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANO_MAXIMO, ANO_MINIMO, acumular, anoValido, composicaoAdm, contratosDoAno, mesDoAnoAnterior, mesesDoAno, pareto, realizadoDoAno, resumirMargem, resumirNumero, rotuloDoMesNaPlanilha, somar, textoDoPeriodo, ultimoMesComDado, variacaoPct,
} from "../src/lib/rito/calculos";
import { coberturaEmMeses, mediaUltimosMeses, medidoPorMes, resumirCarteira } from "../src/lib/rito/carteira";
import { comparativoPorAno } from "../src/lib/rito/comercial";
import { TOLERANCIA, conferirComResultadoOperacional, type EntradaDaConferencia } from "../src/lib/rito/conferencia";
import { abreviar, areaSuave, caminhoSuave, escalaDoEixo, maisProximo, retanguloArredondado, trechos } from "../src/lib/rito/curva";
import { PARAMETROS_DE_CALCULO, enderecoDoResultadoOperacional, filtrosAlterados, lerFiltros, type FiltrosDoRito, type QuaisControlesAparecem } from "../src/lib/rito/filtros";
import { indicesDoAnoAteOMes, linhaDoCcu } from "../src/lib/rito/gaveta";
import { ponteDoAno } from "../src/lib/rito/ponte";
import { META_FECHAMENTO } from "../src/lib/comercial/regras";
import type { PropostaLeve } from "../src/lib/comercial/tipos";
import { resumir, type Area, type FichaDoCentro, type LinhaDoResultado, type Opcoes } from "../src/lib/resultado/calculo";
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
  assert.equal(todos, "/resultado-operacional?de=2026-01&ate=2026-03&vis=ENGENHARIA&cli=Cliente+A&rec=bruta&tipo=proprio&base=competencia&pes=0&imp=0&rad=0&junto=0");
  const chaves = Array.from(new URL(todos, "http://exemplo.teste").searchParams.keys()).filter((k) => k !== "de" && k !== "ate");
  assert.deepEqual(chaves, [...PARAMETROS_DE_CALCULO], "cada parametro de calculo tem o seu lugar no endereco");
  assert.equal(enderecoDoResultadoOperacional(TUDO_ALTERADO, "", "", "").includes("cli="), false, "cliente que nao existe nao vai para o endereco");
  let combinacoes = 0;
  for (const area of ["todas", "ENGENHARIA", "AMBIENTAL"] as const) {
    for (const tipo of ["todos", "proprio", "reembolsavel"] as const) {
      for (const base of ["pagamento", "competencia"] as const) {
        for (const liquida of [true, false]) for (const comPessoal of [true, false]) for (const impNosContratos of [true, false]) for (const rateioAdmNos of [true, false]) for (const juntar of [true, false]) {
          const f: FiltrosDoRito = { area, cliente: "", liquida, tipo, base, comPessoal, impNosContratos, rateioAdmNos, juntar };
          const url = enderecoDoResultadoOperacional(f, "", "2026-01", "2026-06");
          assert.deepEqual(lerFiltros(new URL(url, "http://exemplo.teste").searchParams, CTX), f, url);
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
