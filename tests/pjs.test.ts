// Prestadores PJ (aba PJs do DP): validacao do lancamento, leitura de valor, soma por centro e mes, e o modulo exclusivo. Dados inventados.

import test from "node:test";
import assert from "node:assert/strict";
import { lerValorPj, validarEntradaPj, pjPorCentroEMes, pjEmLinhas, pjDeLinhas, mesAnteriorPj, MES_PJ } from "../src/lib/pjs/pjs";
import { MODULOS, POR_ID, moduloPermitido } from "../src/lib/acesso/catalogo";

const base = { mes: "2026-08", pessoa: "  Fulana   de Tal ", fornecedor: " Empresa Teste LTDA ", codccu: "102295", valor: "9.765,22", referencia: " Mensalista ", semNota: false };

test("lerValorPj: reais do jeito que o DP digita", () => {
  assert.equal(lerValorPj("9.765,22"), 9765.22);
  assert.equal(lerValorPj("R$ 1.234,56"), 1234.56);
  assert.equal(lerValorPj("16500"), 16500);
  assert.equal(lerValorPj("10.000"), 10000);
  assert.equal(lerValorPj("13066.67"), 13066.67);
  assert.equal(lerValorPj("1.234.567,8"), 1234567.8);
  assert.equal(lerValorPj(4200), 4200);
});

test("lerValorPj: o que nao e' valor vira null", () => {
  assert.equal(lerValorPj(""), null);
  assert.equal(lerValorPj(null), null);
  assert.equal(lerValorPj("abc"), null);
  assert.equal(lerValorPj("12,3,4"), null);
  assert.equal(lerValorPj(Number.NaN), null);
});

test("validarEntradaPj: aceita o lancamento certo e arruma os espacos", () => {
  const r = validarEntradaPj(base);
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.dados, { mes: "2026-08", pessoa: "Fulana de Tal", fornecedor: "Empresa Teste LTDA", codccu: "102295", valor: 9765.22, referencia: "Mensalista", semNota: false });
});

test("validarEntradaPj: fornecedor e referencia sao opcionais, valor zero vale, semNota so' com true e o valor vai a centavos", () => {
  const r = validarEntradaPj({ mes: "2026-09", pessoa: "Beltrano", codccu: "13", valor: "10,126", semNota: true });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.dados, { mes: "2026-09", pessoa: "Beltrano", fornecedor: null, codccu: "13", valor: 10.13, referencia: null, semNota: true });
  const zero = validarEntradaPj({ mes: "2026-09", pessoa: "Beltrano", codccu: "13", valor: 0, semNota: "sim" });
  assert.equal(zero.ok, true);
  if (zero.ok) assert.equal(zero.dados.semNota, false);
});

test("validarEntradaPj: devolve todos os erros de uma vez", () => {
  const r = validarEntradaPj({ mes: "2026-13", pessoa: "A", codccu: "ADM", valor: "-5" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.erros.length, 4);
});

test("validarEntradaPj: valor ausente, nao numerico ou acima do limite e' recusado", () => {
  for (const valor of [undefined, "", "dez mil", "20000000", {}]) {
    const r = validarEntradaPj({ ...base, valor });
    assert.equal(r.ok, false, `valor ${JSON.stringify(valor)} deveria ser recusado`);
  }
});

test("validarEntradaPj: centro de custo so' pelo codigo numerico e textos longos demais sao recusados", () => {
  assert.equal(validarEntradaPj({ ...base, codccu: "ADM ENGENHARIA" }).ok, false);
  assert.equal(validarEntradaPj({ ...base, codccu: "1234567890" }).ok, false);
  assert.equal(validarEntradaPj({ ...base, pessoa: "x".repeat(121) }).ok, false);
  assert.equal(validarEntradaPj({ ...base, referencia: "x".repeat(201) }).ok, false);
});

test("MES_PJ: aaaa-mm com mes de 01 a 12", () => {
  assert.ok(MES_PJ.test("2026-01") && MES_PJ.test("2026-12"));
  assert.ok(!MES_PJ.test("2026-00") && !MES_PJ.test("2026-13") && !MES_PJ.test("26-08") && !MES_PJ.test("2026-8"));
});

test("mesAnteriorPj: vira o ano em janeiro", () => {
  assert.equal(mesAnteriorPj("2026-08"), "2026-07");
  assert.equal(mesAnteriorPj("2026-01"), "2025-12");
});

test("pjPorCentroEMes: soma por centro e mes e conta pessoas distintas", () => {
  const mapa = pjPorCentroEMes([
    { codccu: "102295", mes: "2026-08", pessoa: "Ana", valor: 15000 },
    { codccu: "102295", mes: "2026-08", pessoa: "ana", valor: 10000 },
    { codccu: "102295", mes: "2026-08", pessoa: "Bia", valor: 9765.22 },
    { codccu: "102295", mes: "2026-09", pessoa: "Ana", valor: 15000 },
    { codccu: "13", mes: "2026-08", pessoa: "Caio", valor: 10000 },
  ]);
  assert.deepEqual(mapa.get("102295")!.get("2026-08"), { valor: 34765.22, pessoas: 2 });
  assert.deepEqual(mapa.get("102295")!.get("2026-09"), { valor: 15000, pessoas: 1 });
  assert.deepEqual(mapa.get("13")!.get("2026-08"), { valor: 10000, pessoas: 1 });
  assert.equal(mapa.get("13")!.get("2026-09"), undefined);
});

test("pjEmLinhas e pjDeLinhas: ida e volta em ordem fixa", () => {
  const mapa = pjPorCentroEMes([
    { codccu: "13", mes: "2026-08", pessoa: "Caio", valor: 10000 },
    { codccu: "102295", mes: "2026-09", pessoa: "Ana", valor: 15000 },
    { codccu: "102295", mes: "2026-08", pessoa: "Ana", valor: 15000 },
  ]);
  const linhas = pjEmLinhas(mapa);
  assert.deepEqual(linhas.map((l) => `${l.mes}|${l.codccu}`), ["2026-08|102295", "2026-08|13", "2026-09|102295"]);
  assert.deepEqual(pjDeLinhas(linhas).get("13")!.get("2026-08"), { valor: 10000, pessoas: 1 });
  assert.deepEqual(pjDeLinhas(linhas).get("102295")!.get("2026-09"), { valor: 15000, pessoas: 1 });
});

test("sem PJ cadastrado nada muda: mapa e lista vazios", () => {
  assert.equal(pjPorCentroEMes([]).size, 0);
  assert.deepEqual(pjEmLinhas(pjPorCentroEMes([])), []);
  assert.equal(pjDeLinhas([]).size, 0);
});

test("modulo pjs_cadastro: restrito e exclusivo do DP (nem ADMIN entra sem liberacao)", () => {
  const def = POR_ID.get("pjs_cadastro");
  assert.ok(def, "o modulo precisa estar no catalogo");
  assert.equal(def!.restrito, true);
  assert.equal(def!.exclusivo, true);
  assert.equal(def!.grupo, "pessoal");
  assert.equal(def!.href, "/pjs");
  assert.deepEqual([...def!.padraoPapeis], []);
  assert.equal(moduloPermitido(def!, "ADMIN", new Map()), false);
  assert.equal(moduloPermitido(def!, "COLABORADOR", new Map()), false);
  assert.equal(moduloPermitido(def!, "ADMIN", new Map([["pjs_cadastro", true]])), true);
  assert.equal(moduloPermitido(def!, "COLABORADOR", new Map([["pjs_cadastro", true]])), true);
  assert.equal(moduloPermitido(def!, "COLABORADOR", new Map([["pjs_cadastro", false]])), false);
  assert.equal(new Set(MODULOS.map((m) => m.id)).size, MODULOS.length);
});
