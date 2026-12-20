import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANO_MAXIMO, ANO_MINIMO, acumular, anoValido, composicaoAdm, contratosDoAno, mesDoAnoAnterior, mesesDoAno, pareto, realizadoDoAno, resumirMargem, resumirNumero, somar, ultimoMesComDado, variacaoPct,
} from "../src/lib/rito/calculos";
import { coberturaEmMeses, mediaUltimosMeses, medidoPorMes, resumirCarteira } from "../src/lib/rito/carteira";
import { comparativoPorAno } from "../src/lib/rito/comercial";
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
