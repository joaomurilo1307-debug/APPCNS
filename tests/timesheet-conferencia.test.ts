// Conferencia do rateio do timesheet (PURO): compara o custo de pessoal antes e depois da divisao pelas horas aprovadas. Dados inventados (nenhum nome ou valor real).

import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirRateioTimesheet, type LinhaCltConf, type LinhaPjConf } from "../src/lib/timesheet/conferencia";
import { chaveDoPlano, ratearLinhas, type OpcoesRateio, type PlanoRateio } from "../src/lib/timesheet/rateio";
import { chavePessoa } from "../src/lib/pjs/mesclar";

const opcClt: OpcoesRateio<LinhaCltConf> = {
  chave: (l) => chavePessoa(l.nome),
  mes: (l) => l.mes,
  codccu: (l) => l.codccu,
  peso: (l) => l.total + l.proLabore,
  comCentro: (l, codccu) => ({ ...l, codccu }),
  emCentavos: (l) => [Math.round(l.total * 100), Math.round(l.proLabore * 100)],
  deCentavos: (l, c) => ({ ...l, total: c[0] / 100, proLabore: c[1] / 100 }),
};
const opcPj: OpcoesRateio<LinhaPjConf> = {
  chave: (l) => chavePessoa(l.pessoa),
  mes: (l) => l.mes,
  codccu: (l) => l.codccu,
  peso: (l) => l.valor,
  comCentro: (l, codccu) => ({ ...l, codccu }),
  emCentavos: (l) => [Math.round(l.valor * 100)],
  deCentavos: (l, c) => ({ ...l, valor: c[0] / 100 }),
};
const plano = (chave: string, mes: string, partes: [string, number][], fracaoOrigem: number): [string, PlanoRateio] => [
  chaveDoPlano(chave, mes),
  { chave, mes, partes: partes.map(([codccu, fracao]) => ({ codccu, minutos: Math.round(fracao * 1000), fracao })), fracaoOrigem, minutosTotais: 1000 },
];

const cltAntes: LinhaCltConf[] = [
  { nome: "Ana", mes: "2026-08", codccu: "13", total: 9000, proLabore: 1000 }, // custo da Ana: 10.000,00 (folha + pro-labore)
  { nome: "Bia", mes: "2026-08", codccu: "13", total: 5000, proLabore: 0 }, // sem timesheet aprovado: fica onde esta
  { nome: "Ana", mes: "2026-09", codccu: "13", total: 9000, proLabore: 0 }, // setembro sem plano
];
const pjAntes: LinhaPjConf[] = [{ pessoa: "Caio", mes: "2026-08", codccu: "14", valor: 8000 }];
const planos = new Map<string, PlanoRateio>([
  plano("ana", "2026-08", [["100", 0.375], ["200", 0.375]], 0.25), // 25% fica na origem
  plano("caio", "2026-08", [["100", 0.6], ["200", 0.4]], 0),
]);
const depois = () => ({ clt: ratearLinhas<LinhaCltConf>(cltAntes, planos, opcClt).linhas, pj: ratearLinhas<LinhaPjConf>(pjAntes, planos, opcPj).linhas });

test("conferirRateioTimesheet: mes a mes - quantas pessoas foram divididas, quanto custo, e antes = depois", () => {
  const c = conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, depois(), false);
  assert.deepEqual(c.meses, [
    { mes: "2026-08", pessoasClt: 1, pessoasPj: 1, custoDividido: 18_000, antes: 23_000, depois: 23_000, diferenca: 0 }, // Ana 10.000 + Caio 8.000; com a Bia 5.000
    { mes: "2026-09", pessoasClt: 0, pessoasPj: 0, custoDividido: 0, antes: 9_000, depois: 9_000, diferenca: 0 },
  ]);
});

test("conferirRateioTimesheet: o que cada centro enviou e recebeu - o total que saiu e' o que entrou", () => {
  const c = conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, depois(), false);
  assert.deepEqual(c.movimentos, [
    { codccu: "13", mes: "2026-08", saiu: 7_500, entrou: 0 }, // a Ana ficou com 25% (2.500) dos 10.000
    { codccu: "14", mes: "2026-08", saiu: 8_000, entrou: 0 }, // o Caio saiu todo
    { codccu: "100", mes: "2026-08", saiu: 0, entrou: 8_550 }, // 3.750 da Ana + 4.800 do Caio
    { codccu: "200", mes: "2026-08", saiu: 0, entrou: 6_950 }, // 3.750 da Ana + 3.200 do Caio
  ]);
  assert.equal(c.movimentos.reduce((s, m) => s + m.saiu, 0), c.movimentos.reduce((s, m) => s + m.entrou, 0));
  assert.deepEqual(c.pessoas, [], "sem pedir a lista, nenhum nome sai");
});

test("conferirRateioTimesheet: pessoa a pessoa - de onde saiu, para onde foi, a parcela e o valor (a soma das partes fecha com o custo)", () => {
  const c = conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, depois(), true);
  assert.deepEqual(c.pessoas, [
    {
      tipo: "CLT", mes: "2026-08", nome: "Ana", total: 10_000,
      origem: [{ codccu: "13", valor: 10_000 }],
      partes: [{ codccu: "100", valor: 3_750, pct: 0.375 }, { codccu: "200", valor: 3_750, pct: 0.375 }, { codccu: "13", valor: 2_500, pct: 0.25 }],
    },
    {
      tipo: "PJ", mes: "2026-08", nome: "Caio", total: 8_000,
      origem: [{ codccu: "14", valor: 8_000 }],
      partes: [{ codccu: "100", valor: 4_800, pct: 0.6 }, { codccu: "200", valor: 3_200, pct: 0.4 }],
    },
  ]);
  for (const p of c.pessoas) assert.equal(p.partes.reduce((s, x) => s + x.valor, 0), p.total);
});

test("conferirRateioTimesheet: pessoa com linhas em dois centros de origem - cada centro envia a sua parte e o destino recebe a soma", () => {
  const dani: LinhaCltConf[] = [
    { nome: "Dani", mes: "2026-08", codccu: "13", total: 6000, proLabore: 0 },
    { nome: "Dani", mes: "2026-08", codccu: "14", total: 4000, proLabore: 0 },
  ];
  const p = new Map<string, PlanoRateio>([plano("dani", "2026-08", [["100", 0.5]], 0.5)]);
  const r = ratearLinhas<LinhaCltConf>(dani, p, opcClt).linhas;
  const c = conferirRateioTimesheet({ clt: dani, pj: [] }, { clt: r, pj: [] }, true);
  assert.deepEqual(c.movimentos, [
    { codccu: "13", mes: "2026-08", saiu: 3_000, entrou: 0 },
    { codccu: "14", mes: "2026-08", saiu: 2_000, entrou: 0 },
    { codccu: "100", mes: "2026-08", saiu: 0, entrou: 5_000 },
  ]);
  assert.deepEqual(c.pessoas[0].origem, [{ codccu: "13", valor: 6_000 }, { codccu: "14", valor: 4_000 }]);
  assert.deepEqual(c.pessoas[0].partes, [{ codccu: "100", valor: 5_000, pct: 0.5 }, { codccu: "13", valor: 3_000, pct: 0.3 }, { codccu: "14", valor: 2_000, pct: 0.2 }]);
  assert.deepEqual(c.meses.map((m) => [m.mes, m.pessoasClt, m.custoDividido, m.diferenca]), [["2026-08", 1, 10_000, 0]]);
});

test("conferirRateioTimesheet: sem nenhum plano nada foi dividido (sem movimentos, sem pessoas, antes = depois)", () => {
  const semRateio = {
    clt: cltAntes.map((linha) => ({ linha, pct: null })),
    pj: pjAntes.map((linha) => ({ linha, pct: null })),
  };
  const c = conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, semRateio, true);
  assert.deepEqual(c.movimentos, []);
  assert.deepEqual(c.pessoas, []);
  assert.deepEqual(c.meses.map((m) => [m.mes, m.pessoasClt + m.pessoasPj, m.custoDividido, m.antes, m.depois, m.diferenca]), [["2026-08", 0, 0, 23_000, 23_000, 0], ["2026-09", 0, 0, 9_000, 9_000, 0]]);
});

test("conferirRateioTimesheet: se o depois perde ou ganha um centavo a diferenca do mes aparece", () => {
  const d = depois();
  const perdeu = { clt: d.clt.map((x, i) => (i === 0 ? { ...x, linha: { ...x.linha, total: Math.round((x.linha.total - 0.01) * 100) / 100 } } : x)), pj: d.pj };
  assert.equal(conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, perdeu, false).meses[0].diferenca, -0.01);
  const ganhou = { clt: d.clt, pj: d.pj.map((x, i) => (i === 0 ? { ...x, linha: { ...x.linha, valor: x.linha.valor + 0.01 } } : x)) };
  assert.equal(conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, ganhou, false).meses[0].diferenca, 0.01);
});

test("conferirRateioTimesheet: sem custo nenhum devolve tudo vazio", () => {
  assert.deepEqual(conferirRateioTimesheet({ clt: [], pj: [] }, { clt: [], pj: [] }, true), { meses: [], movimentos: [], pessoas: [] });
});
