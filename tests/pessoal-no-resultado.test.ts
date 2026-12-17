// Como o custo de pessoal de um centro chega ao Resultado Operacional (PURO): pessoas lancadas + timesheet = custo do centro; + rateio ADM = pessoal no Resultado.
// Dados inventados (nenhum nome ou valor real).

import { test } from "node:test";
import assert from "node:assert/strict";
import { pessoalDoCentro, somarPessoal, temPessoal, type SeriesDePessoal } from "../src/lib/custoPessoal/noResultado";

const centro = (pessoal: number[] | null, timesheet?: number[] | null, rateioAdm?: number[] | null): SeriesDePessoal => ({ pessoal, timesheet, rateioAdm });

test("pessoalDoCentro: com rateio ADM - lancadas + timesheet = custo do centro; + rateio = pessoal no Resultado", () => {
  // tres meses: o pessoal da API ja inclui o timesheet e o rateio ADM
  const c = centro([1000, 2000, 3000], [100, -50, 0], [200, 200, 0]);
  const p = pessoalDoCentro(c, [0, 1, 2], true);
  assert.deepEqual(p, { lancadas: 5550, timesheet: 50, doCentro: 5600, rateioAdm: 400, noResultado: 6000 });
  assert.equal(p.lancadas + p.timesheet, p.doCentro);
  assert.equal(p.doCentro + p.rateioAdm, p.noResultado);
  assert.equal(p.noResultado, 6000, "e' a soma do pessoal da API");
});

test("pessoalDoCentro: sem rateio ADM - o rateio some e o pessoal no Resultado e' o custo do centro", () => {
  const c = centro([1000, 2000, 3000], [100, -50, 0], [200, 200, 0]);
  const p = pessoalDoCentro(c, [0, 1, 2], false);
  assert.deepEqual(p, { lancadas: 5550, timesheet: 50, doCentro: 5600, rateioAdm: 0, noResultado: 5600 });
});

test("pessoalDoCentro: so' os meses pedidos entram e mes que a API nao tem (indice negativo) conta zero", () => {
  const c = centro([1000, 2000, 3000], [100, -50, 0], [200, 200, 0]);
  assert.deepEqual(pessoalDoCentro(c, [1], true), { lancadas: 1850, timesheet: -50, doCentro: 1800, rateioAdm: 200, noResultado: 2000 });
  assert.deepEqual(pessoalDoCentro(c, [-1, 2], true), { lancadas: 3000, timesheet: 0, doCentro: 3000, rateioAdm: 0, noResultado: 3000 });
  assert.deepEqual(pessoalDoCentro(c, [], true), { lancadas: 0, timesheet: 0, doCentro: 0, rateioAdm: 0, noResultado: 0 });
});

test("pessoalDoCentro: sem acesso ao pessoal (series nulas ou ausentes) nao ha nada a mostrar", () => {
  const p = pessoalDoCentro(centro(null), [0, 1], true);
  assert.deepEqual(p, { lancadas: 0, timesheet: 0, doCentro: 0, rateioAdm: 0, noResultado: 0 });
  assert.equal(temPessoal(p), false);
  assert.equal(temPessoal(pessoalDoCentro(centro([0.01]), [0], true)), true);
  const semTimesheet = pessoalDoCentro(centro([500, 500]), [0, 1], true);
  assert.deepEqual(semTimesheet, { lancadas: 1000, timesheet: 0, doCentro: 1000, rateioAdm: 0, noResultado: 1000 });
});

test("pessoalDoCentro: a soma e' em centavos inteiros (0,10 + 0,20 = 0,30)", () => {
  const p = pessoalDoCentro(centro([0.1, 0.2], [0.05, 0], [0.01, 0.02]), [0, 1], true);
  assert.deepEqual(p, { lancadas: 0.22, timesheet: 0.05, doCentro: 0.27, rateioAdm: 0.03, noResultado: 0.3 });
});

test("somarPessoal: na empresa toda o timesheet e o rateio ADM somam zero, com ou sem rateio - o total do pessoal nao muda", () => {
  // um nucleo ADM que manda custo para dois contratos (rateio) e dois contratos que trocam horas (timesheet); o pessoal da API ja inclui os dois movimentos
  const centros = [
    centro([5000 - 3000, 4000 - 2400], [0, 0], [-3000, -2400]), // nucleo ADM: perdeu 3.000 e 2.400
    centro([6000 + 1000 + 1800, 6000 + 1000 + 1800], [1000, 1000], [1800, 1800]), // contrato A: recebeu horas e rateio
    centro([2000 - 1000 + 1200, 2000 - 1000 + 600], [-1000, -1000], [1200, 600]), // contrato B: mandou horas e recebeu rateio
  ];
  for (const comRateio of [true, false]) {
    const linhas = centros.map((c) => pessoalDoCentro(c, [0, 1], comRateio));
    const total = somarPessoal(linhas);
    assert.equal(total.timesheet, 0, `timesheet soma zero (comRateio=${comRateio})`);
    assert.equal(total.rateioAdm, 0, `rateio ADM soma zero (comRateio=${comRateio})`);
    assert.equal(total.noResultado, total.lancadas, `o total do pessoal no Resultado e' o total lancado (comRateio=${comRateio})`);
    assert.equal(total.doCentro, total.lancadas);
  }
  // os valores de cada centro mudam com o botao, mas o total da empresa nao (25.000 nos dois casos)
  const com = centros.map((c) => pessoalDoCentro(c, [0, 1], true));
  const sem = centros.map((c) => pessoalDoCentro(c, [0, 1], false));
  assert.equal(somarPessoal(com).noResultado, 25_000);
  assert.equal(somarPessoal(sem).noResultado, 25_000);
  // nucleo ADM: lancou 9.000 e mandou 5.400 aos contratos; sem rateio fica com os 9.000
  assert.deepEqual(com[0], { lancadas: 9000, timesheet: 0, doCentro: 9000, rateioAdm: -5400, noResultado: 3600 });
  assert.deepEqual(sem[0], { lancadas: 9000, timesheet: 0, doCentro: 9000, rateioAdm: 0, noResultado: 9000 });
  // contrato A: lancou 12.000, recebeu 2.000 em horas e 3.600 de rateio
  assert.deepEqual(com[1], { lancadas: 12_000, timesheet: 2000, doCentro: 14_000, rateioAdm: 3600, noResultado: 17_600 });
  assert.deepEqual(sem[1], { lancadas: 12_000, timesheet: 2000, doCentro: 14_000, rateioAdm: 0, noResultado: 14_000 });
  // contrato B: lancou 4.000, mandou 2.000 em horas e recebeu 1.800 de rateio
  assert.deepEqual(com[2], { lancadas: 4000, timesheet: -2000, doCentro: 2000, rateioAdm: 1800, noResultado: 3800 });
  assert.deepEqual(sem[2], { lancadas: 4000, timesheet: -2000, doCentro: 2000, rateioAdm: 0, noResultado: 2000 });
});
