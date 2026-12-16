// Rateio do custo de pessoal pelo timesheet (PURO): quem tem o timesheet Aprovado no mes tem o custo dividido entre os centros dos contratos, pelas horas.
// Dados inventados (nenhum nome ou valor real).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chaveContrato, chaveDoPlano, ligarChaves, MAX_MINUTOS_NO_MES, MES_TS, montarPlanos, PRIMEIRO_MES_DO_RATEIO, ratearLinhas, religarPlanos,
  type ContratoTs, type HoraTs, type OpcoesRateio, type PlanoRateio, type StatusTs,
} from "../src/lib/timesheet/rateio";
import { chavePessoa } from "../src/lib/pjs/mesclar";
import { percentualTimesheet, pessoasTexto } from "../src/lib/custoPessoal/formato";

const perto = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ""} ${a} != ${b}`);

const CONTRATOS: ContratoTs[] = [
  { nome: "ALCOA CT 1", codccu: "100" },
  { nome: "ADM Engenharia", codccu: "200" },
  { nome: "ADM Férias", codccu: null },
  { nome: "Proposta", codccu: "  " },
];

test("MES_TS: so' aaaa-mm com mes de 01 a 12", () => {
  for (const ok of ["2026-01", "2026-12", "1999-09"]) assert.equal(MES_TS.test(ok), true, ok);
  for (const no of ["2026-00", "2026-13", "2026-1", "26-01", "2026-01-01", ""]) assert.equal(MES_TS.test(no), false, no);
  assert.equal(MAX_MINUTOS_NO_MES, 44640);
});

test("montarPlanos: so' quem esta Aprovado e tem hora em contrato com centro; hora sem centro vira a fatia que fica na origem", () => {
  const status: StatusTs[] = [
    { mes: "2026-08", chave: "ana", status: "Aprovado" },
    { mes: "2026-08", chave: "bia", status: "Aberto" },
    { mes: "2026-08", chave: "caio", status: "Aprovado" },
    { mes: "2026-08", chave: "dani", status: "Pendente" },
    { mes: "2026-08", chave: "edu", status: "Reprovado" },
  ];
  const horas: HoraTs[] = [
    { mes: "2026-08", chave: "ana", contrato: "alcoa ct 1", minutos: 7200 }, // 120 h (o nome do contrato casa sem diferenca de caixa)
    { mes: "2026-08", chave: "ana", contrato: "ADM Engenharia", minutos: 7200 }, // 120 h
    { mes: "2026-08", chave: "ana", contrato: "ADM Ferias", minutos: 4800 }, // 80 h sem centro: fica na origem (sem acento tambem casa)
    { mes: "2026-08", chave: "ana", contrato: "ALCOA CT 1", minutos: 0 }, // zero: ignorado
    { mes: "2026-08", chave: "bia", contrato: "ALCOA CT 1", minutos: 9600 }, // nao aprovado
    { mes: "2026-08", chave: "caio", contrato: "ADM Férias", minutos: 9600 }, // so' contrato sem centro
    { mes: "2026-08", chave: "dani", contrato: "ALCOA CT 1", minutos: 9600 }, // pendente
    { mes: "2026-08", chave: "edu", contrato: "ALCOA CT 1", minutos: 9600 }, // reprovado
    { mes: "2026-08", chave: "fabi", contrato: "ALCOA CT 1", minutos: 9600 }, // sem status
    { mes: "2026-09", chave: "ana", contrato: "ALCOA CT 1", minutos: 9600 }, // outro mes: sem status aprovado
  ];
  const planos = montarPlanos(horas, status, CONTRATOS);
  assert.deepEqual(Array.from(planos.keys()), ["2026-08|ana"]);
  const p = planos.get("2026-08|ana")!;
  assert.deepEqual(p.partes.map((x) => x.codccu), ["100", "200"]);
  assert.deepEqual(p.partes.map((x) => x.minutos), [7200, 7200]);
  perto(p.partes[0].fracao, 0.375);
  perto(p.partes[1].fracao, 0.375);
  perto(p.fracaoOrigem, 0.25);
  assert.equal(p.minutosTotais, 19200);
  perto(p.partes.reduce((s, x) => s + x.fracao, 0) + p.fracaoOrigem, 1, "as fatias fecham 100%");
});

test("montarPlanos: 'desde' deixa os meses anteriores fora do rateio (agosto de 2026 em diante)", () => {
  const horas: HoraTs[] = [
    { mes: "2026-07", chave: "ana", contrato: "ALCOA CT 1", minutos: 600 },
    { mes: "2026-08", chave: "ana", contrato: "ALCOA CT 1", minutos: 600 },
    { mes: "2026-12", chave: "ana", contrato: "ALCOA CT 1", minutos: 600 },
  ];
  const status: StatusTs[] = [
    { mes: "2026-07", chave: "ana", status: "Aprovado" },
    { mes: "2026-08", chave: "ana", status: "Aprovado" },
    { mes: "2026-12", chave: "ana", status: "Aprovado" },
  ];
  assert.equal(PRIMEIRO_MES_DO_RATEIO, "2026-08");
  assert.deepEqual(Array.from(montarPlanos(horas, status, CONTRATOS).keys()).sort(), ["2026-07|ana", "2026-08|ana", "2026-12|ana"]);
  assert.deepEqual(Array.from(montarPlanos(horas, status, CONTRATOS, PRIMEIRO_MES_DO_RATEIO).keys()).sort(), ["2026-08|ana", "2026-12|ana"]);
  assert.deepEqual(Array.from(montarPlanos(horas, status, CONTRATOS, "2026-12").keys()), ["2026-12|ana"]);
});

test("montarPlanos: a mesma pessoa em dois contratos do mesmo centro soma, e os centros saem em ordem numerica", () => {
  const contratos: ContratoTs[] = [{ nome: "A", codccu: "102335" }, { nome: "B", codccu: "102335" }, { nome: "C", codccu: "9" }];
  const planos = montarPlanos(
    [
      { mes: "2026-09", chave: "ana", contrato: "A", minutos: 600 },
      { mes: "2026-09", chave: "ana", contrato: "B", minutos: 600 },
      { mes: "2026-09", chave: "ana", contrato: "C", minutos: 1200 },
    ],
    [{ mes: "2026-09", chave: "ana", status: "Aprovado" }],
    contratos,
  );
  const p = planos.get("2026-09|ana")!;
  assert.deepEqual(p.partes.map((x) => [x.codccu, x.minutos]), [["9", 1200], ["102335", 1200]]);
  perto(p.fracaoOrigem, 0);
});

test("ligarChaves: igual; aproximado so' quando ha UM candidato com o mesmo primeiro e ultimo nome; ambiguo ou nome unico nao liga", () => {
  const custo = ["ana paula souza", "carlos eduardo lima", "joao silva", "maria de fatima costa", "maria fatima costa", "jo�o pereira", "rita"];
  const ts = ["joao silva", "ana souza", "maria costa", "pedro", "carlos lima", "carlos alberto lima", "joao pereira", "rita", "sem candidato nenhum"];
  const { ligacoes, aproximadas } = ligarChaves(ts, custo);
  assert.equal(ligacoes.get("joao silva"), "joao silva", "igual");
  assert.equal(ligacoes.get("ana souza"), "ana paula souza", "aproximado: um candidato");
  assert.equal(ligacoes.has("maria costa"), false, "dois candidatos: nao liga");
  assert.equal(ligacoes.has("pedro"), false, "um nome so', sem igual: nao liga");
  assert.equal(ligacoes.get("carlos lima"), "carlos eduardo lima");
  assert.equal(ligacoes.has("carlos alberto lima"), false, "nome do meio diferente: nao liga");
  assert.equal(ligacoes.get("joao pereira"), "jo�o pereira", "acento perdido na leitura vale por 0 a 2 letras");
  assert.equal(ligacoes.get("rita"), "rita", "um nome so' liga quando e' igual");
  assert.equal(ligacoes.has("sem candidato nenhum"), false);
  const feitas = aproximadas.map((a) => `${a.timesheet}>${a.custo}`).sort();
  assert.deepEqual(feitas, ["ana souza>ana paula souza", "carlos lima>carlos eduardo lima", "joao pereira>jo�o pereira"]);
});

test("religarPlanos: passa a chave do timesheet para a da folha; sem ligacao sai; duas pessoas do timesheet na mesma da folha no mes contam conflito", () => {
  const plano = (chave: string, mes: string): PlanoRateio => ({ chave, mes, partes: [{ codccu: "100", minutos: 60, fracao: 1 }], fracaoOrigem: 0, minutosTotais: 60 });
  const planos = new Map<string, PlanoRateio>([
    [chaveDoPlano("ana souza", "2026-08"), plano("ana souza", "2026-08")],
    [chaveDoPlano("ana p souza", "2026-08"), plano("ana p souza", "2026-08")],
    [chaveDoPlano("ana souza", "2026-09"), plano("ana souza", "2026-09")],
    [chaveDoPlano("bia", "2026-08"), plano("bia", "2026-08")],
  ]);
  const ligacoes = new Map([["ana souza", "ana paula souza"], ["ana p souza", "ana paula souza"]]);
  const r = religarPlanos(planos, ligacoes);
  assert.deepEqual(Array.from(r.planos.keys()).sort(), ["2026-08|ana paula souza", "2026-09|ana paula souza"]);
  assert.equal(r.planos.get("2026-08|ana paula souza")!.chave, "ana paula souza");
  assert.equal(r.conflitos, 1);
});

// ---------------------------------------------------------------- ratearLinhas

type L = { nome: string; mes: string; codccu: string; valor: number; origem?: string };
const opc: OpcoesRateio<L> = {
  chave: (l) => chavePessoa(l.nome),
  mes: (l) => l.mes,
  codccu: (l) => l.codccu,
  peso: (l) => l.valor,
  comCentro: (l, codccu) => ({ ...l, codccu, origem: "timesheet" }),
  escalar: (l, f) => ({ ...l, valor: l.valor * f }),
  somar: (a, b) => ({ ...a, valor: a.valor + b.valor }),
};
const planoDe = (chave: string, mes: string, partes: [string, number][], fracaoOrigem: number): [string, PlanoRateio] => [
  chaveDoPlano(chave, mes),
  { chave, mes, partes: partes.map(([codccu, fracao]) => ({ codccu, minutos: Math.round(fracao * 1000), fracao })), fracaoOrigem, minutosTotais: 1000 },
];
const soma = (ls: ReadonlyArray<{ linha: L }>) => ls.reduce((s, x) => s + x.linha.valor, 0);

test("ratearLinhas: divide pelas horas, a fatia sem contrato fica na origem e o total da pessoa nao muda", () => {
  const planos = new Map([planoDe("ana", "2026-08", [["100", 0.375], ["200", 0.375]], 0.25)]);
  const r = ratearLinhas<L>([{ nome: "Ana", mes: "2026-08", codccu: "13", valor: 10000 }], planos, opc);
  assert.deepEqual(r.linhas.map((x) => [x.linha.codccu, Math.round(x.linha.valor)]), [["13", 2500], ["100", 3750], ["200", 3750]]);
  assert.deepEqual(r.linhas.map((x) => x.pct), [0.25, 0.375, 0.375]);
  assert.equal(r.linhas[0].linha.origem, undefined, "a fatia que ficou na origem segue como era");
  assert.equal(r.linhas[1].linha.origem, "timesheet");
  perto(soma(r.linhas), 10000);
  assert.equal(r.pessoasRateadas, 1);
  assert.deepEqual(r.porMes, [{ mes: "2026-08", pessoas: 1, peso: 10000 }]);
});

test("ratearLinhas: quando um centro dos contratos e' o de origem, as linhas se juntam numa so'", () => {
  const planos = new Map([planoDe("ana", "2026-08", [["100", 0.375], ["200", 0.375]], 0.25)]);
  const r = ratearLinhas<L>([{ nome: "Ana", mes: "2026-08", codccu: "100", valor: 10000 }], planos, opc);
  assert.deepEqual(r.linhas.map((x) => [x.linha.codccu, Math.round(x.linha.valor)]), [["100", 6250], ["200", 3750]]);
  perto(r.linhas[0].pct!, 0.625);
  perto(soma(r.linhas), 10000);
});

test("ratearLinhas: pessoa com linhas em dois centros de origem: soma, divide e a fatia de origem volta na proporcao de antes", () => {
  const linhas: L[] = [{ nome: "Ana", mes: "2026-08", codccu: "13", valor: 6000 }, { nome: "Ana", mes: "2026-08", codccu: "14", valor: 4000 }];
  const meio = new Map([planoDe("ana", "2026-08", [["100", 0.5]], 0.5)]);
  const r = ratearLinhas<L>(linhas, meio, opc);
  assert.deepEqual(r.linhas.map((x) => [x.linha.codccu, Math.round(x.linha.valor)]), [["13", 3000], ["14", 2000], ["100", 5000]]);
  perto(soma(r.linhas), 10000);
  assert.deepEqual(r.linhas.map((x) => x.pct), [0.3, 0.2, 0.5]);
  const tudo = new Map([planoDe("ana", "2026-08", [["100", 1]], 0)]);
  const t = ratearLinhas<L>(linhas, tudo, opc);
  assert.deepEqual(t.linhas.map((x) => [x.linha.codccu, Math.round(x.linha.valor), x.pct]), [["100", 10000, 1]]);
});

test("ratearLinhas: sem plano, em outro mes ou sem custo, a linha passa igual (pct null) e nao conta como pessoa dividida", () => {
  const planos = new Map([planoDe("ana", "2026-08", [["100", 1]], 0)]);
  const linhas: L[] = [
    { nome: "Bia", mes: "2026-08", codccu: "13", valor: 500 }, // sem plano
    { nome: "Ana", mes: "2026-09", codccu: "13", valor: 700 }, // plano e' de agosto
    { nome: "Ana", mes: "2026-08", codccu: "13", valor: 0 }, // sem custo
  ];
  const r = ratearLinhas<L>(linhas, planos, opc);
  assert.deepEqual(r.linhas.map((x) => [x.linha.nome, x.linha.codccu, x.linha.valor, x.pct]), [["Bia", "13", 500, null], ["Ana", "13", 700, null], ["Ana", "13", 0, null]]);
  assert.equal(r.pessoasRateadas, 0);
  assert.deepEqual(r.porMes, []);
});

test("ratearLinhas: a ligacao e' pelo nome sem acento e caixa; porMes conta pessoas e custo de cada mes", () => {
  const planos = new Map([planoDe("ana paula", "2026-08", [["100", 1]], 0), planoDe("bia", "2026-08", [["200", 1]], 0), planoDe("bia", "2026-09", [["200", 0.5]], 0.5)]);
  const linhas: L[] = [
    { nome: "ANA  PAULA", mes: "2026-08", codccu: "13", valor: 1000 },
    { nome: "Bía", mes: "2026-08", codccu: "13", valor: 2000 },
    { nome: "Bia", mes: "2026-09", codccu: "13", valor: 3000 },
  ];
  const r = ratearLinhas<L>(linhas, planos, opc);
  assert.equal(r.pessoasRateadas, 3);
  assert.deepEqual(r.porMes, [{ mes: "2026-08", pessoas: 2, peso: 3000 }, { mes: "2026-09", pessoas: 1, peso: 3000 }]);
  perto(soma(r.linhas), 6000);
});

test("ratearLinhas: em muitas pessoas e meses a soma por pessoa e mes nunca muda e as parcelas somam 1", () => {
  let estado = 7; // gerador deterministico (mulberry32): o teste repete sempre igual
  const aleatorio = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const centros = ["100", "200", "300", "400"];
  const linhas: L[] = [];
  const planos = new Map<string, PlanoRateio>();
  for (let p = 0; p < 40; p++) {
    for (const mes of ["2026-08", "2026-09", "2026-10"]) {
      const origens = 1 + Math.floor(aleatorio() * 2);
      for (let o = 0; o < origens; o++) linhas.push({ nome: `Pessoa ${p}`, mes, codccu: `${10 + o}`, valor: Math.round(aleatorio() * 1_000_000) / 100 });
      if (aleatorio() < 0.7) {
        const usados = centros.filter(() => aleatorio() < 0.5);
        if (usados.length === 0) continue;
        const minutos = usados.map(() => 1 + Math.floor(aleatorio() * 5000));
        const sem = Math.floor(aleatorio() * 3000);
        const total = minutos.reduce((s, m) => s + m, 0) + sem;
        const [k, pl] = planoDe(chavePessoa(`Pessoa ${p}`), mes, usados.map((c, i) => [c, minutos[i] / total] as [string, number]), sem / total);
        planos.set(k, pl);
      }
    }
  }
  const r = ratearLinhas<L>(linhas, planos, opc);
  const antes = new Map<string, number>();
  for (const l of linhas) antes.set(`${l.mes}|${l.nome}`, (antes.get(`${l.mes}|${l.nome}`) ?? 0) + l.valor);
  const depois = new Map<string, number>();
  const pcts = new Map<string, number>();
  for (const x of r.linhas) {
    const k = `${x.linha.mes}|${x.linha.nome}`;
    depois.set(k, (depois.get(k) ?? 0) + x.linha.valor);
    if (x.pct !== null) pcts.set(k, (pcts.get(k) ?? 0) + x.pct);
  }
  assert.equal(antes.size, depois.size);
  for (const [k, v] of antes) perto(depois.get(k) ?? NaN, v, k);
  for (const [k, v] of pcts) perto(v, 1, `parcelas de ${k}`);
  assert.ok(pcts.size > 20, "o teste exercitou o rateio");
});

test("PJ: o mesmo mecanismo vale para o valor do PJ (peso = valor)", () => {
  type P = { pessoa: string; mes: string; codccu: string; valor: number; semNota: boolean };
  const o: OpcoesRateio<P> = {
    chave: (l) => chavePessoa(l.pessoa), mes: (l) => l.mes, codccu: (l) => l.codccu, peso: (l) => l.valor,
    comCentro: (l, codccu) => ({ ...l, codccu }), escalar: (l, f) => ({ ...l, valor: l.valor * f }), somar: (a, b) => ({ ...a, valor: a.valor + b.valor }),
  };
  const planos = new Map([planoDe("kleber", "2026-10", [["100", 0.6], ["200", 0.4]], 0)]);
  const r = ratearLinhas<P>([{ pessoa: "Kleber", mes: "2026-10", codccu: "13", valor: 8000, semNota: true }], planos, o);
  assert.deepEqual(r.linhas.map((x) => [x.linha.codccu, Math.round(x.linha.valor), x.linha.semNota]), [["100", 4800, true], ["200", 3200, true]]);
});

test("chaveContrato casa sem acento, caixa e espaco; percentualTimesheet e pessoasTexto formatam para a tela", () => {
  assert.equal(chaveContrato("  ADM   Férias "), chaveContrato("adm ferias"));
  assert.equal(percentualTimesheet(0.4), "40%");
  assert.equal(percentualTimesheet(1), "100%");
  assert.equal(percentualTimesheet(0.004), "<1%");
  assert.equal(pessoasTexto(12), "12");
  assert.equal(pessoasTexto(12.04), "12");
  assert.equal(pessoasTexto(12.5), "12,5");
  assert.equal(pessoasTexto(0), "0");
});
