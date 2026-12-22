// Horas do timesheet na conferencia do rateio (PURO): a cada pessoa dividida, as horas aprovadas, as horas de cada centro, as sem centro de custo e a parcela das horas. Dados inventados (nenhum nome, hora ou valor real).

import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirRateioTimesheet, type LinhaCltConf, type LinhaPjConf, type PessoaConferida } from "../src/lib/timesheet/conferencia";
import { horasFecham, horasPorMes, horasTexto, juntarHoras, quemMovimentou, type PessoaComHoras } from "../src/lib/timesheet/horas";
import { conferirHorasDosContratos, contratosDoRateio, type PessoaDoRateio } from "../src/lib/timesheet/porContrato";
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
/** Plano de 1.000 minutos: cada parte em fracao (minutos = fracao x 1.000); o que sobra e' a fracao que fica na origem (horas sem centro). */
const plano = (chave: string, mes: string, partes: [string, number][], fracaoOrigem: number): [string, PlanoRateio] => [
  chaveDoPlano(chave, mes),
  { chave, mes, partes: partes.map(([codccu, fracao]) => ({ codccu, minutos: Math.round(fracao * 1000), fracao })), fracaoOrigem, minutosTotais: 1000 },
];

const cltAntes: LinhaCltConf[] = [
  { nome: "Ana", mes: "2026-08", codccu: "13", total: 9000, proLabore: 1000 }, // custo da Ana: 10.000,00
  { nome: "Bia", mes: "2026-08", codccu: "13", total: 5000, proLabore: 0 }, // sem plano: fica onde esta
];
const pjAntes: LinhaPjConf[] = [{ pessoa: "Caio", mes: "2026-08", codccu: "14", valor: 8000 }];
const planos = new Map<string, PlanoRateio>([
  plano("ana", "2026-08", [["100", 0.375], ["200", 0.375]], 0.25), // 25% das horas sem centro de custo: ficam na origem
  plano("caio", "2026-08", [["100", 0.6], ["200", 0.4]], 0),
]);
const conferidas = (): PessoaConferida[] =>
  conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, { clt: ratearLinhas<LinhaCltConf>(cltAntes, planos, opcClt).linhas, pj: ratearLinhas<LinhaPjConf>(pjAntes, planos, opcPj).linhas }, true).pessoas;

test("horasTexto: minutos em horas, com os minutos so' quando existem e o milhar em pt-BR", () => {
  assert.equal(horasTexto(0), "0h");
  assert.equal(horasTexto(60), "1h");
  assert.equal(horasTexto(5), "0h05");
  assert.equal(horasTexto(9_600), "160h");
  assert.equal(horasTexto(10_110), "168h30");
  assert.equal(horasTexto(3_210 * 60), "3.210h");
  assert.equal(horasTexto(-30), "0h", "nunca negativo");
  assert.equal(horasTexto(89.6), "1h30", "minutos inteiros");
});

test("juntarHoras: horas aprovadas, horas de cada centro e a parcela; as horas sem centro ficam no centro de origem", () => {
  const r = juntarHoras(conferidas(), planos);
  assert.equal(r.length, 2);
  const [ana, caio] = r;
  assert.equal(ana.nome, "Ana");
  assert.equal(ana.minutos, 1000);
  assert.equal(ana.minutosSemCentro, 250);
  assert.deepEqual(ana.partes.map((x) => [x.codccu, x.minutos, x.minutosSemCentro, x.pctHoras]), [["100", 375, 0, 0.375], ["200", 375, 0, 0.375], ["13", 250, 250, 0.25]]);
  assert.equal(caio.nome, "Caio");
  assert.equal(caio.minutos, 1000);
  assert.equal(caio.minutosSemCentro, 0);
  assert.deepEqual(caio.partes.map((x) => [x.codccu, x.minutos, x.minutosSemCentro, x.pctHoras]), [["100", 600, 0, 0.6], ["200", 400, 0, 0.4]]);
  for (const p of r) {
    assert.ok(horasFecham(p), `${p.nome}: as horas das partes somam as horas aprovadas`);
    assert.ok(Math.abs(p.partes.reduce((s, x) => s + x.pctHoras, 0) - 1) < 1e-12, `${p.nome}: os percentuais somam 100%`);
    assert.equal(p.partes.reduce((s, x) => s + x.valor, 0), p.total, `${p.nome}: o valor continua o da divisao em centavos`);
  }
  // o valor de cada centro e' o custo x a parcela das horas (aqui os numeros sao redondos)
  assert.deepEqual(ana.partes.map((x) => x.valor), ana.partes.map((x) => ana.total * x.pctHoras));
});

test("juntarHoras: pessoa com linhas em dois centros de origem - as horas sem centro se repartem na proporcao do custo de cada origem", () => {
  const dani: LinhaCltConf[] = [
    { nome: "Dani", mes: "2026-08", codccu: "13", total: 6000, proLabore: 0 },
    { nome: "Dani", mes: "2026-08", codccu: "14", total: 4000, proLabore: 0 },
  ];
  const p = new Map<string, PlanoRateio>([plano("dani", "2026-08", [["100", 0.5]], 0.5)]);
  const pessoas = conferirRateioTimesheet({ clt: dani, pj: [] }, { clt: ratearLinhas<LinhaCltConf>(dani, p, opcClt).linhas, pj: [] }, true).pessoas;
  const [d] = juntarHoras(pessoas, p);
  assert.equal(d.minutos, 1000);
  assert.equal(d.minutosSemCentro, 500);
  assert.deepEqual(d.partes.map((x) => [x.codccu, x.minutos, x.minutosSemCentro]), [["100", 500, 0], ["13", 300, 300], ["14", 200, 200]]);
  assert.ok(horasFecham(d));
});

test("juntarHoras: o resto dos minutos que nao se divide por igual vai, um a um, para as maiores sobras (a soma e' sempre o total)", () => {
  const gil: PessoaConferida = {
    tipo: "CLT", mes: "2026-08", nome: "Gil", total: 10_000,
    origem: [{ codccu: "13", valor: 5_000 }, { codccu: "14", valor: 3_000 }, { codccu: "15", valor: 2_000 }],
    partes: [
      { codccu: "100", valor: 9_345.79, pct: 100 / 107 }, { codccu: "13", valor: 327.1, pct: 3.5 / 107 }, { codccu: "14", valor: 196.26, pct: 2.1 / 107 }, { codccu: "15", valor: 130.85, pct: 1.4 / 107 },
    ],
  };
  const p = new Map<string, PlanoRateio>([[chaveDoPlano("gil", "2026-08"), { chave: "gil", mes: "2026-08", partes: [{ codccu: "100", minutos: 100, fracao: 100 / 107 }], fracaoOrigem: 7 / 107, minutosTotais: 107 }]]);
  const [g] = juntarHoras([gil], p);
  assert.equal(g.minutos, 107);
  assert.equal(g.minutosSemCentro, 7);
  assert.deepEqual(g.partes.map((x) => [x.codccu, x.minutos, x.minutosSemCentro]), [["100", 100, 0], ["13", 4, 4], ["14", 2, 2], ["15", 1, 1]]);
  assert.ok(horasFecham(g));
});

test("juntarHoras: o percentual e' o das horas, nao o do valor (tres destinos iguais de um custo que nao divide por tres)", () => {
  const hugo: LinhaCltConf[] = [{ nome: "Hugo", mes: "2026-08", codccu: "13", total: 10, proLabore: 0 }];
  const tres = (codccu: string) => ({ codccu, minutos: 300, fracao: 1 / 3 });
  const p = new Map<string, PlanoRateio>([[chaveDoPlano("hugo", "2026-08"), { chave: "hugo", mes: "2026-08", partes: [tres("100"), tres("200"), tres("300")], fracaoOrigem: 0, minutosTotais: 900 }]]);
  const pessoas = conferirRateioTimesheet({ clt: hugo, pj: [] }, { clt: ratearLinhas<LinhaCltConf>(hugo, p, opcClt).linhas, pj: [] }, true).pessoas;
  const [h] = juntarHoras(pessoas, p);
  assert.equal(h.partes.reduce((s, x) => s + Math.round(x.valor * 100), 0), 1000, "os valores somam o custo ao centavo");
  assert.ok(h.partes.every((x) => Math.abs(x.pct - 1 / 3) > 1e-6), "R$ 10,00 em tres vira 3,34 + 3,33 + 3,33: a parcela do valor nunca e' exatamente 1/3");
  for (const x of h.partes) assert.ok(Math.abs(x.pctHoras - 1 / 3) < 1e-12, "a parcela mostrada e' a das horas: 300 de 900 minutos");
  assert.ok(horasFecham(h));
});

test("juntarHoras: centro de origem que tambem e' contrato do timesheet junta as horas lancadas e as sem centro no mesmo centro", () => {
  const eva: LinhaCltConf[] = [{ nome: "Eva", mes: "2026-08", codccu: "13", total: 1000, proLabore: 0 }];
  const p = new Map<string, PlanoRateio>([plano("eva", "2026-08", [["13", 0.5], ["100", 0.25]], 0.25)]);
  const pessoas = conferirRateioTimesheet({ clt: eva, pj: [] }, { clt: ratearLinhas<LinhaCltConf>(eva, p, opcClt).linhas, pj: [] }, true).pessoas;
  const [e] = juntarHoras(pessoas, p);
  assert.deepEqual(e.partes.map((x) => [x.codccu, x.valor, x.minutos, x.minutosSemCentro, x.pctHoras]), [["13", 750, 750, 250, 0.75], ["100", 250, 250, 0, 0.25]]);
  assert.ok(horasFecham(e));
  // o saldo do centro 13 e' negativo (saiu 250), mesmo com 500 minutos lancados nele: conta como quem enviou
  const q = quemMovimentou([e]);
  assert.deepEqual(q.get("2026-08|13"), { pessoasSairam: 1, pessoasEntraram: 0, minutosEntraram: 0 });
  assert.deepEqual(q.get("2026-08|100"), { pessoasSairam: 0, pessoasEntraram: 1, minutosEntraram: 250 });
});

test("juntarHoras: sem plano nao ha hora conhecida (minutos nulos, parcela do valor) e nada a conferir", () => {
  const [sem] = juntarHoras([conferidas()[0]], new Map());
  assert.equal(sem.minutos, null);
  assert.equal(sem.minutosSemCentro, 0);
  assert.deepEqual(sem.partes.map((x) => [x.minutos, x.pctHoras]), conferidas()[0].partes.map((x) => [0, x.pct]));
  assert.ok(horasFecham(sem));
  assert.deepEqual(juntarHoras([], planos), []);
});

test("horasFecham: um minuto a mais ou a menos nas partes aparece", () => {
  const [ana] = juntarHoras(conferidas(), planos);
  assert.ok(horasFecham(ana));
  assert.equal(horasFecham({ ...ana, partes: ana.partes.map((x, i) => (i === 0 ? { ...x, minutos: x.minutos + 1 } : x)) }), false);
  assert.equal(horasFecham({ ...ana, partes: ana.partes.map((x, i) => (i === 0 ? { ...x, minutos: x.minutos - 1 } : x)) }), false);
});

test("horasPorMes: soma as horas de cada mes, separa as sem centro e conta a pessoa uma vez (CLT e PJ do mesmo nome)", () => {
  const r = juntarHoras(conferidas(), planos);
  assert.deepEqual(horasPorMes(r), [{ mes: "2026-08", minutos: 2000, minutosEmContratos: 1750, minutosSemCentro: 250 }]);
  const repetida: PessoaComHoras = { ...r[0], tipo: "PJ" };
  assert.deepEqual(horasPorMes([...r, repetida]), horasPorMes(r), "a mesma pessoa com CLT e PJ no mes nao dobra as horas");
  const setembro: PessoaComHoras = { ...r[1], mes: "2026-09" };
  assert.deepEqual(horasPorMes([setembro, ...r]).map((m) => [m.mes, m.minutos]), [["2026-08", 2000], ["2026-09", 1000]], "em ordem de mes");
  const semHora: PessoaComHoras = { ...r[0], minutos: null };
  assert.deepEqual(horasPorMes([semHora]), []);
  assert.deepEqual(horasPorMes([]), []);
});

test("quemMovimentou: por mes e centro, quantas pessoas enviaram e receberam e as horas lancadas de quem recebeu (sem nome)", () => {
  const r = juntarHoras(conferidas(), planos);
  const q = quemMovimentou(r);
  assert.deepEqual(q.get("2026-08|13"), { pessoasSairam: 1, pessoasEntraram: 0, minutosEntraram: 0 }); // a Ana tirou 7.500 (ficou com 2.500)
  assert.deepEqual(q.get("2026-08|14"), { pessoasSairam: 1, pessoasEntraram: 0, minutosEntraram: 0 }); // o Caio saiu todo
  assert.deepEqual(q.get("2026-08|100"), { pessoasSairam: 0, pessoasEntraram: 2, minutosEntraram: 975 }); // Ana 375 + Caio 600
  assert.deepEqual(q.get("2026-08|200"), { pessoasSairam: 0, pessoasEntraram: 2, minutosEntraram: 775 }); // Ana 375 + Caio 400
  assert.equal(q.size, 4);
  assert.deepEqual(Array.from(quemMovimentou([]).keys()), []);
  // a mesma regra do "enviou e recebeu": so' ha pessoa enviando onde ha valor saindo e pessoa recebendo onde ha valor entrando
  const mov = conferirRateioTimesheet({ clt: cltAntes, pj: pjAntes }, { clt: ratearLinhas<LinhaCltConf>(cltAntes, planos, opcClt).linhas, pj: ratearLinhas<LinhaPjConf>(pjAntes, planos, opcPj).linhas }, false).movimentos;
  for (const m of mov) {
    const x = q.get(`${m.mes}|${m.codccu}`);
    assert.ok(x, `${m.codccu}: tem quem movimentou`);
    assert.equal(m.saiu > 0, (x?.pessoasSairam ?? 0) > 0, `${m.codccu}: quem enviou`);
    assert.equal(m.entrou > 0, (x?.pessoasEntraram ?? 0) > 0, `${m.codccu}: quem recebeu`);
  }
});

test("quemMovimentou: a mesma pessoa com CLT e PJ no mesmo centro conta uma vez e as horas dela tambem", () => {
  const r = juntarHoras(conferidas(), planos);
  const q = quemMovimentou([...r, { ...r[1], tipo: "CLT" }]); // o Caio repetido
  assert.deepEqual(q.get("2026-08|100"), { pessoasSairam: 0, pessoasEntraram: 2, minutosEntraram: 975 });
});

test("quemMovimentou: centro que e' de origem e tambem recebe conta so' as horas lancadas nele, sem as sem-centro que ficaram", () => {
  const fe: LinhaCltConf[] = [
    { nome: "Fe", mes: "2026-08", codccu: "13", total: 9000, proLabore: 0 },
    { nome: "Fe", mes: "2026-08", codccu: "14", total: 1000, proLabore: 0 },
  ];
  const p = new Map<string, PlanoRateio>([plano("fe", "2026-08", [["14", 0.6], ["100", 0.2]], 0.2)]);
  const pessoas = conferirRateioTimesheet({ clt: fe, pj: [] }, { clt: ratearLinhas<LinhaCltConf>(fe, p, opcClt).linhas, pj: [] }, true).pessoas;
  const [f] = juntarHoras(pessoas, p);
  assert.deepEqual(f.partes.map((x) => [x.codccu, x.valor, x.minutos, x.minutosSemCentro]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))), [["100", 2000, 200, 0], ["13", 1800, 180, 180], ["14", 6200, 620, 20]]);
  assert.ok(horasFecham(f));
  const q = quemMovimentou([f]);
  assert.deepEqual(q.get("2026-08|14"), { pessoasSairam: 0, pessoasEntraram: 1, minutosEntraram: 600 }, "dos 620 minutos do centro 14, 20 sao horas sem centro que ja estavam la");
  assert.deepEqual(q.get("2026-08|100"), { pessoasSairam: 0, pessoasEntraram: 1, minutosEntraram: 200 });
  assert.deepEqual(q.get("2026-08|13"), { pessoasSairam: 1, pessoasEntraram: 0, minutosEntraram: 0 });
});

const COM_HORAS: PessoaDoRateio[] = [
  { tipo: "CLT", nome: "Ana Exemplo", total: 1000, minutos: 1000, minutosSemCentro: 0, origem: [{ codccu: "913", nome: "Núcleo Delta", valor: 1000 }], partes: [{ codccu: "911", nome: "Contrato Alfa", valor: 600, pct: 0.6, minutos: 600, minutosSemCentro: 0 }, { codccu: "912", nome: "Contrato Beta", valor: 400, pct: 0.4, minutos: 400, minutosSemCentro: 0 }] },
  { tipo: "PJ", nome: "Bruno Teste", total: 500, minutos: 500, minutosSemCentro: 100, origem: [{ codccu: "914", nome: "Núcleo Gama", valor: 500 }], partes: [{ codccu: "911", nome: "Contrato Alfa", valor: 400, pct: 0.8, minutos: 400, minutosSemCentro: 0 }, { codccu: "914", nome: "Núcleo Gama", valor: 100, pct: 0.2, minutos: 100, minutosSemCentro: 100 }] },
];

test("timesheet contrato a contrato com horas: as horas de cada contrato, a parcela das horas de cada pessoa e a soma que fecha com as horas aprovadas", () => {
  const c = contratosDoRateio(COM_HORAS);
  assert.deepEqual(c.map((x) => [x.codccu, x.total, x.minutos]), [["911", 1000, 1000], ["912", 400, 400], ["914", 100, 100]]);
  assert.deepEqual(c[0].pessoas.map((p) => [p.nome, p.minutos, p.pctHoras, p.minutosSemCentro]), [["Ana Exemplo", 600, 0.6, 0], ["Bruno Teste", 400, 0.8, 0]]);
  assert.deepEqual(c[2].pessoas.map((p) => [p.nome, p.minutos, p.pctHoras, p.minutosSemCentro]), [["Bruno Teste", 100, 0.2, 100]]);
  assert.deepEqual(conferirHorasDosContratos(COM_HORAS), { dosContratos: 1500, dasPessoas: 1500, completo: true, fecha: true });
});

test("timesheet contrato a contrato com horas: CLT e PJ da mesma pessoa contam uma vez; hora que nao fecha ou que falta aparece", () => {
  const repetida = [...COM_HORAS, { ...COM_HORAS[0], tipo: "PJ" as const }];
  assert.deepEqual(contratosDoRateio(repetida).map((x) => [x.codccu, x.minutos]), [["911", 1000], ["912", 400], ["914", 100]], "a Ana repetida nao dobra as horas do contrato");
  assert.deepEqual(conferirHorasDosContratos(repetida), { dosContratos: 1500, dasPessoas: 1500, completo: true, fecha: true });
  const torta = COM_HORAS.map((p, i) => (i === 0 ? { ...p, partes: [{ ...p.partes[0], minutos: 601 }, p.partes[1]] } : p));
  assert.deepEqual(conferirHorasDosContratos(torta), { dosContratos: 1501, dasPessoas: 1500, completo: true, fecha: false });
  const semHora = [{ ...COM_HORAS[0], minutos: null }, COM_HORAS[1]];
  assert.equal(conferirHorasDosContratos(semHora).completo, false);
  assert.equal(conferirHorasDosContratos(semHora).fecha, false);
  assert.deepEqual(conferirHorasDosContratos([]), { dosContratos: 0, dasPessoas: 0, completo: false, fecha: false });
});

test("timesheet contrato a contrato: sem as horas na lista o resultado e' o de antes (nenhum campo de hora aparece)", () => {
  const antigas: PessoaDoRateio[] = [{ tipo: "CLT", nome: "Ana Exemplo", total: 1000, origem: [{ codccu: "911", nome: "Contrato Alfa", valor: 1000 }], partes: [{ codccu: "912", nome: "Contrato Beta", valor: 600, pct: 0.6 }, { codccu: "911", nome: "Contrato Alfa", valor: 400, pct: 0.4 }] }];
  const c = contratosDoRateio(antigas);
  assert.deepEqual(Object.keys(c[0]).sort(), ["codccu", "nome", "pessoas", "total"]);
  assert.deepEqual(Object.keys(c[0].pessoas[0]).sort(), ["nome", "pct", "tipo", "valor"]);
  assert.equal(conferirHorasDosContratos(antigas).completo, false);
});
