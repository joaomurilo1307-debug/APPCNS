import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANO_MAXIMO, ANO_MINIMO, anoValido, chaveDasMetas, lerMetasGravadas, lerNumeroBR, metasPreenchidas, metasVazias, serializarMetas, validarMetas, type MetasDoAno,
} from "../src/lib/rito/metas";
import {
  acumular, atingimentoDe, composicaoAdm, contratosDoAno, derivarMetas, mesDoAnoAnterior, mesesDoAno, pareto, realizadoDoAno, resumirMargem, resumirMeta, situacaoDe, somar, ultimoMesComDado, variacaoPct,
} from "../src/lib/rito/calculos";
import { resumir, type Area, type FichaDoCentro, type LinhaDoResultado, type Opcoes } from "../src/lib/resultado/calculo";
import { MODULOS, PAPEIS_DO_SISTEMA, POR_ID, moduloPermitido, nivelDoModulo, type NivelAcesso } from "../src/lib/acesso/catalogo";

// Rito de Gestao: metas por ano e calculos do painel. Dados INVENTADOS (centros 901 a 906 nao existem; nomes e valores sao de teste).

const LIQ: Opcoes = { liquida: true, comPessoal: true };
const BRUTA: Opcoes = { liquida: false, comPessoal: true };
const m12 = (v: number[]): number[] => [...v, ...Array.from({ length: 12 - v.length }, () => 0)];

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

const METAS: MetasDoAno = {
  ano: 2026,
  areas: { ENGENHARIA: { faturamento: m12([1000, 2000]), margem: m12([0.2, 0.25]) }, AMBIENTAL: { faturamento: m12([500, 500]), margem: m12([0.1, 0.1]) } },
  custoAdm: m12([120, 100]),
};

// ------------------------------------------------------------------------------------------------ metas derivadas e realizado

test("metas derivadas: resultado = faturamento x margem por area; lucro = resultado - custo ADM; a empresa e' a soma das areas", () => {
  const d = derivarMetas(METAS);
  assert.deepEqual(d.areas.ENGENHARIA.resultado.slice(0, 3), [200, 500, 0]);
  assert.deepEqual(d.areas.AMBIENTAL.resultado.slice(0, 3), [50, 50, 0]);
  assert.deepEqual(d.empresa.faturamento.slice(0, 3), [1500, 2500, 0]);
  assert.deepEqual(d.empresa.resultado.slice(0, 3), [250, 550, 0]);
  assert.deepEqual(d.empresa.custoAdm.slice(0, 3), [120, 100, 0]);
  assert.deepEqual(d.empresa.lucro.slice(0, 3), [130, 450, 0]);
  assert.deepEqual(acumular(d.empresa.lucro).slice(0, 3), [130, 580, 580]);
  assert.deepEqual(acumular([0.1, 0.2, 0.3]), [0.1, 0.3, 0.6], "centavos nao acumulam erro de ponto flutuante");
  assert.equal(somar([0.1, 0.2]), 0.3);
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

// ------------------------------------------------------------------------------------------------ realizado x meta

test("realizado x meta (maior e' melhor): mes, acumulado ate o mes de referencia e o que falta no ano", () => {
  const real = m12([1500, 2300, 500]);
  const meta = m12([1500, 2500]);
  const r = resumirMeta(real, meta, 1, "maior");
  assert.deepEqual(r.mes, { realizado: 2300, meta: 2500, atingimento: 0.92, saldo: -200, situacao: "abaixo" });
  assert.deepEqual(r.acumulado, { realizado: 3800, meta: 4000, atingimento: 0.95, saldo: -200, situacao: "abaixo" });
  assert.deepEqual(r.ano, { meta: 4000, falta: 200 });
  const jan = resumirMeta(real, meta, 0, "maior");
  assert.equal(jan.mes.situacao, "atingida");
  assert.equal(jan.mes.atingimento, 1);
  assert.equal(jan.mes.saldo, 0);
  const sobra = resumirMeta(m12([5000]), m12([1000]), 0, "maior");
  assert.deepEqual(sobra.ano, { meta: 1000, falta: 0 });
  assert.equal(sobra.mes.saldo, 4000);
});

test("custo ADM (menor e' melhor): dentro do teto e' atingida; a folga do ano e' o que ainda cabe", () => {
  const r = resumirMeta(m12([60, 60, 60]), m12([120, 100]), 1, "menor");
  assert.equal(r.mes.situacao, "atingida");
  assert.equal(r.mes.saldo, 40);
  assert.equal(r.acumulado.saldo, 100);
  assert.deepEqual(r.ano, { meta: 220, falta: 100 });
  const estourou = resumirMeta(m12([150]), m12([100]), 0, "menor");
  assert.equal(estourou.mes.situacao, "abaixo");
  assert.equal(estourou.mes.saldo, -50);
  assert.equal(estourou.ano.falta, -50);
});

test("sem meta cadastrada: sem percentual e situacao sem-meta; nunca divide por zero; mes de referencia fora de 0 a 11 e' limitado", () => {
  const r = resumirMeta(m12([100]), m12([]), 0, "maior");
  assert.equal(r.mes.atingimento, null);
  assert.equal(r.mes.situacao, "sem-meta");
  assert.equal(r.acumulado.atingimento, null);
  assert.deepEqual(r.ano, { meta: 0, falta: 0 });
  assert.equal(atingimentoDe(10, 0), null);
  assert.equal(atingimentoDe(10, -5), null);
  assert.equal(situacaoDe(5, 0, "menor"), "sem-meta");
  assert.equal(resumirMeta(m12([1, 2]), m12([1, 2]), 99, "maior").mes.realizado, 0, "limitado a dezembro");
  assert.equal(resumirMeta(m12([1, 2]), m12([1, 2]), -3, "maior").mes.realizado, 1, "limitado a janeiro");
});

test("margem operacional: realizado x meta; sem faturamento nao existe margem", () => {
  const d = derivarMetas(METAS);
  const res = m12([840, 1250]);
  const fat = m12([1500, 2300]);
  const m = resumirMargem(res, fat, d.empresa.resultado, d.empresa.faturamento, 0);
  assert.ok(Math.abs((m.mes.realizado as number) - 0.56) < 1e-9);
  assert.ok(Math.abs((m.mes.meta as number) - 250 / 1500) < 1e-9);
  assert.equal(m.mes.situacao, "atingida");
  const m1 = resumirMargem(res, fat, d.empresa.resultado, d.empresa.faturamento, 1);
  assert.ok(Math.abs((m1.acumulado.realizado as number) - 2090 / 3800) < 1e-9);
  assert.ok(Math.abs((m1.acumulado.meta as number) - 800 / 4000) < 1e-9);
  const sem = resumirMargem(m12([0]), m12([0]), m12([100]), m12([1000]), 0);
  assert.equal(sem.mes.realizado, null);
  assert.equal(sem.mes.diferenca, null);
  assert.equal(sem.mes.situacao, "sem-meta");
  const abaixo = resumirMargem(m12([50]), m12([1000]), m12([200]), m12([1000]), 0);
  assert.equal(abaixo.mes.situacao, "abaixo");
  assert.ok(Math.abs((abaixo.mes.diferenca as number) + 0.15) < 1e-9);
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

// ------------------------------------------------------------------------------------------------ gravacao das metas

const BONS = { ano: 2026, areas: { ENGENHARIA: { faturamento: m12([1000.456]), margem: m12([0.123456]) }, AMBIENTAL: { faturamento: m12([]), margem: m12([]) } }, custoAdm: m12([200]) };

test("validar metas: normaliza centavos e margem; recusa negativo, margem fora do intervalo, tamanho errado, ano fora e lixo", () => {
  const v = validarMetas(BONS);
  assert.equal(v.ok, true);
  if (v.ok) {
    assert.equal(v.metas.areas.ENGENHARIA.faturamento[0], 1000.46);
    assert.equal(v.metas.areas.ENGENHARIA.margem[0], 0.1235);
  }
  const erro = (x: unknown): string => {
    const r = validarMetas(x);
    assert.equal(r.ok, false);
    return r.ok ? "" : r.erro;
  };
  assert.match(erro({ ...BONS, custoAdm: m12([-1]) }), /negativo/i);
  assert.match(erro({ ...BONS, areas: { ...BONS.areas, ENGENHARIA: { faturamento: m12([1]), margem: m12([1.5]) } } }), /margem/i);
  assert.match(erro({ ...BONS, custoAdm: [1, 2, 3] }), /12 meses/);
  assert.match(erro({ ...BONS, ano: 2025 }), /ano/i);
  assert.match(erro({ ...BONS, ano: 2041 }), /ano/i);
  erro({ ...BONS, ano: 2026.5 });
  erro({ ...BONS, custoAdm: m12([Number.NaN]) });
  erro({ ...BONS, custoAdm: m12([Number.POSITIVE_INFINITY]) });
  erro({ ...BONS, custoAdm: ["a", ...m12([]).slice(1)] });
  erro({ ano: 2026 });
  erro(null);
  erro("texto");
  erro([]);
});

test("ler o gravado: ausente, quebrado ou de outro ano = metas vazias (a tela avisa; nada quebra); o que foi gravado volta igual", () => {
  for (const ruim of [null, undefined, "", "{", "[]", "null", JSON.stringify({ ...BONS, ano: 2027 })]) {
    const m = lerMetasGravadas(ruim, 2026);
    assert.equal(m.ano, 2026);
    assert.equal(metasPreenchidas(m), false);
    assert.equal(m.atualizadoEm, null);
  }
  const ok = validarMetas(BONS);
  if (!ok.ok) throw new Error(ok.erro);
  const texto = serializarMetas(ok.metas, "2026-12-19T10:00:00.000Z", "Pessoa de teste");
  const lido = lerMetasGravadas(texto, 2026);
  assert.equal(lido.areas.ENGENHARIA.faturamento[0], 1000.46);
  assert.equal(lido.atualizadoEm, "2026-12-19T10:00:00.000Z");
  assert.equal(lido.atualizadoPor, "Pessoa de teste");
  assert.equal(metasPreenchidas(lido), true);
  assert.equal(lerMetasGravadas(texto, 2027).atualizadoEm, null, "outro ano nao herda");
  assert.equal(metasPreenchidas(metasVazias(2026)), false);
  assert.equal(chaveDasMetas(2026), "rito_gestao:metas:2026");
});

test("ano valido e numero digitado em portugues", () => {
  assert.equal(anoValido(ANO_MINIMO), true);
  assert.equal(anoValido(ANO_MAXIMO), true);
  for (const x of [ANO_MINIMO - 1, ANO_MAXIMO + 1, 2026.5, "2026", null, undefined, Number.NaN]) assert.equal(anoValido(x), false, String(x));
  assert.equal(lerNumeroBR("1.234.567,89"), 1234567.89);
  assert.equal(lerNumeroBR("1234567,89"), 1234567.89);
  assert.equal(lerNumeroBR("1234567.89"), 1234567.89);
  assert.equal(lerNumeroBR("R$ 2.000,00"), 2000);
  assert.equal(lerNumeroBR("1.234"), 1234, "ponto com grupo de tres digitos e' milhar");
  assert.equal(lerNumeroBR("1.5"), 1.5);
  assert.equal(lerNumeroBR("12,5%"), 12.5);
  assert.equal(lerNumeroBR("-5"), -5);
  for (const ruim of ["", "   ", "abc", "1,2,3", "12a", "--1"]) assert.equal(lerNumeroBR(ruim), null, ruim);
});

// ------------------------------------------------------------------------------------------------ acesso ao modulo

test("modulo rito_gestao: restrito e sem origem; ADMIN entra, os demais so' com liberacao; EDITAR so' com o nivel gravado", () => {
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
  assert.equal(nivelDoModulo(def, "COLABORADOR", liberado, new Map<string, NivelAcesso>([["rito_gestao", "EDITAR"]])), "EDITAR");
  assert.equal(nivelDoModulo(def, "COLABORADOR", nenhuma, new Map()), null, "sem liberacao nao ha nivel");
});
