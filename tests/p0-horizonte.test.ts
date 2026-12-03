import { test } from "node:test";
import assert from "node:assert/strict";
import { compararMes } from "../src/lib/p0/comparar";
import { compararHorizonte, compararReceitaMensal, mesesAteMes } from "../src/lib/p0/horizonte";
import type { ContaDoContrato } from "../src/lib/custos/agregacao";

const iso = (m: string) => `${m}-01T00:00:00.000Z`;
const conta = (nome: string, codigo: number | null, grupoCodigo: string, grupoNome: string, reembolsavel: boolean, valores: Record<string, number>): ContaDoContrato => ({
  contaFinanceira: nome,
  codigo,
  grupoCodigo,
  grupoNome,
  reembolsavel,
  total: Object.values(valores).reduce((s, v) => s + v, 0),
  meses: Object.entries(valores).map(([m, valor]) => ({ competencia: iso(m), valor })),
});

const SEM_FILTRO = { tipo: "todos", grupo: "todos" } as const;
const PERIODO = { mesIni: "2026-07", mesFim: "2026-12" };
const perto = (a: number, b: number) => Math.abs(a - b) < 0.005;

// P0 de exemplo: PJ (Pessoal), notebook (TI) e duas contas R de reembolsavel (80 por mes juntas)
const p0 = [
  conta("Serviços Terceiros PJ", 84, "206", "Pessoal", false, { "2026-08": 100, "2026-09": 100, "2026-10": 100 }),
  conta("Locação de Desktop / Notebook", 122, "208", "Tecnologia (TI)", false, { "2026-08": 10, "2026-09": 10 }),
  conta("R - Locacao de Veículos", 218, "reembR", "Reembolsáveis · contas R", true, { "2026-08": 50, "2026-09": 50, "2026-10": 50 }),
  conta("R - Hospedagem para Contratos", 185, "reembR", "Reembolsáveis · contas R", true, { "2026-08": 30, "2026-09": 30, "2026-10": 30 }),
];

test("mesesAteMes: os n meses que terminam no mes, atravessando o ano", () => {
  assert.deepEqual(mesesAteMes("2026-11", 3), ["2026-09", "2026-10", "2026-11"]);
  assert.deepEqual(mesesAteMes("2027-01", 3), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(mesesAteMes("2026-12", 1), ["2026-12"]);
  assert.deepEqual(mesesAteMes("2026-02", 3), ["2025-12", "2026-01", "2026-02"]);
  assert.deepEqual(mesesAteMes("2026-03", 3), ["2026-01", "2026-02", "2026-03"]);
});

test("compararHorizonte: soma tres meses por conta, guarda o previsto e o realizado de cada mes e fecha com compararMes", () => {
  const real = [
    conta("Serviços Terceiros PJ", 84, "206", "Pessoal", false, { "2026-08": 90, "2026-09": 130, "2026-10": 100 }),
    conta("Locação de Desktop / Notebook", 122, "208", "Tecnologia (TI)", false, { "2026-08": 10 }),
    conta("Material de Escritório", 50, "209", "Escritório", false, { "2026-09": 25 }), // sem previsao no P0
  ];
  const meses = ["2026-08", "2026-09", "2026-10"];
  const h = compararHorizonte({ p0, realizado: real, meses, periodo: PERIODO, filtros: SEM_FILTRO });

  assert.deepEqual(h.meses, meses);
  assert.deepEqual(h.temP0, [true, true, true]);
  assert.deepEqual(h.modosReembolsavel, ["agregado", "agregado", "agregado"]);
  assert.deepEqual(h.previstoMes, [190, 190, 180]);
  assert.deepEqual(h.realizadoMes, [100, 155, 100]);
  assert.equal(h.previsto, 560);
  assert.equal(h.realizado, 355);
  assert.equal(h.delta, -205);
  assert.ok(Math.abs((h.pct ?? 0) - -205 / 560) < 1e-9);

  const linhas = h.grupos.flatMap((g) => g.linhas);
  const pj = linhas.find((l) => l.chave === "c84")!;
  assert.deepEqual(pj.previstoMes, [100, 100, 100]);
  assert.deepEqual(pj.realizadoMes, [90, 130, 100]);
  assert.equal(pj.previsto, 300);
  assert.equal(pj.realizado, 320);
  assert.equal(pj.delta, 20);
  assert.equal(pj.status, "acima");
  assert.ok(Math.abs((pj.pct ?? 0) - 20 / 300) < 1e-9);

  const ti = linhas.find((l) => l.chave === "c122")!; // previsto em 2 meses, realizado so' no primeiro
  assert.deepEqual(ti.previstoMes, [10, 10, 0]);
  assert.deepEqual(ti.realizadoMes, [10, 0, 0]);
  assert.equal(ti.status, "abaixo");

  const reemb = linhas.find((l) => l.chave === "reemb-unica")!; // contas R somadas (50 + 30) e nada realizado
  assert.deepEqual(reemb.previstoMes, [80, 80, 80]);
  assert.equal(reemb.realizado, 0);
  assert.equal(reemb.status, "nao_realizado");

  const material = linhas.find((l) => l.chave === "c50")!;
  assert.equal(material.previsto, 0);
  assert.equal(material.realizado, 25);
  assert.equal(material.pct, null);
  assert.equal(material.status, "sem_previsao");

  assert.deepEqual(h.contagem, { igual: 0, acima: 1, abaixo: 1, sem_previsao: 1, nao_realizado: 1 });
  assert.equal(h.grupos.length, 4);

  // o total de cada mes e' o mesmo do comparativo de um mes so', e as linhas fecham com o total
  meses.forEach((mes, i) => {
    const c = compararMes({ p0, realizado: real, mes, periodo: PERIODO, filtros: SEM_FILTRO });
    assert.equal(h.previstoMes[i], c.previsto);
    assert.equal(h.realizadoMes[i], c.realizado);
    assert.ok(perto(linhas.reduce((s, l) => s + l.previstoMes[i], 0), h.previstoMes[i]));
    assert.ok(perto(linhas.reduce((s, l) => s + l.realizadoMes[i], 0), h.realizadoMes[i]));
  });
  for (const g of h.grupos) {
    assert.ok(perto(g.linhas.reduce((s, l) => s + l.previsto, 0), g.previsto));
    assert.ok(perto(g.linhas.reduce((s, l) => s + l.realizado, 0), g.realizado));
  }
});

test("compararHorizonte: mes fora do periodo do P0 fica sem previsto e o realizado dele aparece sem previsao", () => {
  const real = [conta("Serviços Terceiros PJ", 84, "206", "Pessoal", false, { "2026-05": 40, "2026-06": 50, "2026-07": 60 })];
  const h = compararHorizonte({ p0, realizado: real, meses: ["2026-05", "2026-06", "2026-07"], periodo: PERIODO, filtros: SEM_FILTRO });
  assert.deepEqual(h.temP0, [false, false, true]);
  assert.deepEqual(h.previstoMes, [0, 0, 0]);
  assert.deepEqual(h.realizadoMes, [40, 50, 60]);
  assert.equal(h.previsto, 0);
  assert.equal(h.realizado, 150);
  assert.equal(h.pct, null);
  const pj = h.grupos.flatMap((g) => g.linhas).find((l) => l.chave === "c84")!;
  assert.equal(pj.status, "sem_previsao");
});

test("compararHorizonte: reembolsavel muda de criterio entre os meses (conta unica ate set, contas R em out) e os totais continuam batendo", () => {
  const soReemb = p0.filter((c) => c.grupoCodigo === "reembR");
  const real = [
    conta("Despesas Reembolsáveis", 67, "reemb", "Reembolsáveis · conta antiga", true, { "2026-08": 95, "2026-09": 90 }),
    conta("R - Locacao de Veículos", 218, "reembR", "Reembolsáveis · contas R", true, { "2026-10": 55 }),
    conta("R - Hospedagem para Contratos", 185, "reembR", "Reembolsáveis · contas R", true, { "2026-10": 25 }),
  ];
  const meses = ["2026-08", "2026-09", "2026-10"];
  const h = compararHorizonte({ p0: soReemb, realizado: real, meses, periodo: PERIODO, filtros: SEM_FILTRO });
  assert.deepEqual(h.modosReembolsavel, ["agregado", "agregado", "linha"]);
  assert.deepEqual(h.previstoMes, [80, 80, 80]);
  assert.deepEqual(h.realizadoMes, [95, 90, 80]);
  const linhas = h.grupos.flatMap((g) => g.linhas);
  assert.deepEqual(linhas.map((l) => l.chave).sort(), ["c185", "c218", "reemb-unica"]);
  assert.deepEqual(linhas.find((l) => l.chave === "reemb-unica")!.realizadoMes, [95, 90, 0]);
  assert.deepEqual(linhas.find((l) => l.chave === "c218")!.realizadoMes, [0, 0, 55]);
  assert.deepEqual(linhas.find((l) => l.chave === "c185")!.previstoMes, [0, 0, 30]);
  assert.equal(h.previsto, 240);
  assert.equal(h.realizado, 265);
});

test("compararHorizonte: os filtros valem para todos os meses", () => {
  const real = [conta("Serviços Terceiros PJ", 84, "206", "Pessoal", false, { "2026-08": 90, "2026-09": 130, "2026-10": 100 }), conta("Despesas Reembolsáveis", 67, "reemb", "Reembolsáveis · conta antiga", true, { "2026-08": 95 })];
  const h = compararHorizonte({ p0, realizado: real, meses: ["2026-08", "2026-09", "2026-10"], periodo: PERIODO, filtros: { tipo: "proprio", grupo: "todos" } });
  const linhas = h.grupos.flatMap((g) => g.linhas);
  assert.ok(linhas.length > 0 && linhas.every((l) => !l.reembolsavel));
  assert.deepEqual(h.previstoMes, [110, 110, 100]);
  assert.deepEqual(h.realizadoMes, [90, 130, 100]);
  const busca = compararHorizonte({ p0, realizado: real, meses: ["2026-08", "2026-09", "2026-10"], periodo: PERIODO, filtros: SEM_FILTRO, busca: "notebook" });
  assert.deepEqual(busca.previstoMes, [10, 10, 0]);
  assert.equal(busca.grupos.length, 1);
});

test("compararReceitaMensal: desvio so' nos meses fechados; o mes em andamento mostra o realizado mas fica fora do desvio", () => {
  const previsto = new Map([["2026-08", 100], ["2026-09", 100], ["2026-10", 100], ["2026-11", 100], ["2026-12", 100]]);
  const realizado = new Map([["2026-08", 90], ["2026-09", 110], ["2026-10", 100], ["2026-11", 40]]);
  const r = compararReceitaMensal({ meses: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], previsto, periodo: { mesIni: "2026-08", mesFim: "2027-01" }, realizado, mesAtual: "2026-11" });
  const [ago, set, out, nov, dez] = r.meses;
  assert.deepEqual([ago.previsto, ago.realizado, ago.delta, ago.pct], [100, 90, -10, -0.1]);
  assert.deepEqual([set.previsto, set.realizado, set.delta, set.pct], [100, 110, 10, 0.1]);
  assert.deepEqual([out.previsto, out.realizado, out.delta, out.pct], [100, 100, 0, 0]);
  assert.deepEqual([nov.previsto, nov.realizado, nov.delta, nov.pct, nov.parcial], [100, 40, null, null, true]);
  assert.deepEqual([dez.previsto, dez.realizado, dez.delta, dez.pct, dez.parcial], [100, null, null, null, false]);
  assert.equal(r.previsto, 500);
  assert.equal(r.realizado, 340);
  assert.deepEqual(r.fechados, { previsto: 300, realizado: 300, delta: 0, pct: 0, n: 3, ate: "2026-10" });
});

test("compararReceitaMensal: pausa dentro do P0 vale zero, mes fora do P0 fica sem previsto e sem P0 nao ha desvio", () => {
  const previsto = new Map([["2026-08", 100]]);
  const realizado = new Map([["2026-07", 30], ["2026-08", 80]]);
  const r = compararReceitaMensal({ meses: ["2026-07", "2026-08", "2026-09"], previsto, periodo: { mesIni: "2026-08", mesFim: "2026-10" }, realizado, mesAtual: "2026-12" });
  assert.deepEqual([r.meses[0].previsto, r.meses[0].delta], [null, null]); // jul: antes do P0
  assert.deepEqual([r.meses[1].previsto, r.meses[1].delta, r.meses[1].pct], [100, -20, -0.2]);
  assert.deepEqual([r.meses[2].previsto, r.meses[2].realizado, r.meses[2].delta, r.meses[2].pct], [0, 0, 0, null]); // set: pausa no P0 (sem linha)
  assert.deepEqual(r.fechados, { previsto: 100, realizado: 80, delta: -20, pct: -0.2, n: 2, ate: "2026-09" });

  const semP0 = compararReceitaMensal({ meses: ["2026-08", "2026-09"], previsto: null, realizado, mesAtual: "2026-12" });
  assert.ok(semP0.meses.every((m) => m.previsto === null && m.delta === null && m.pct === null));
  assert.equal(semP0.fechados, null);
  assert.equal(semP0.previsto, 0);
  assert.equal(semP0.realizado, 80);

  // sem `periodo`, so' vale o mes que esta' no mapa
  const semPeriodo = compararReceitaMensal({ meses: ["2026-08", "2026-09"], previsto, realizado, mesAtual: "2026-12" });
  assert.equal(semPeriodo.meses[0].previsto, 100);
  assert.equal(semPeriodo.meses[1].previsto, null);
});
