// Rateio ADM do custo de pessoal (PURO): o custo de pessoal que fica nos nucleos ADM e' dividido entre os contratos, mes a mes, por 60% de pessoas + 40% de faturamento bruto,
// em centavos inteiros (a soma dos contratos e' exatamente o custo dos nucleos). Dados inventados (nenhum nome ou valor real).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  centavosDaFolha, gruposZerados, GRUPOS_RATEIO, montarRateioAdm, movimentosDoRateioAdm, PESO_PESSOAS_PADRAO, ratearAdm, somaDosGrupos,
  type BaseContrato, type CentroDaFicha, type EntradaRateioAdm, type ValoresPorGrupo,
} from "../src/lib/rateioAdm/calculo";
import { zerar, type Componentes } from "../src/lib/custoPessoal/componentes";

const perto = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ""} ${a} != ${b}`);
/** Igualdade numerica sem a diferenca entre 0 e -0 (que o assert.equal estrito enxerga). */
const igual = (a: number, b: number, msg?: string) => assert.ok(a === b, `${msg ?? ""} ${a} != ${b}`);
const pool = (folha: number, provisoes = 0, prolabore = 0, pj = 0): ValoresPorGrupo => ({ folha, provisoes, prolabore, pj });

// ---------------------------------------------------------------- ratearAdm: a conta de um mes

test("ratearAdm: o exemplo do Joao - contrato com 20% das pessoas e 10% do faturamento fica com 16% do custo (60% x 20% + 40% x 10%)", () => {
  const base: BaseContrato[] = [
    { codccu: "X", pessoas: 50, faturamento: 1_000_000 }, // 50 de 250 pessoas e R$ 1 mi de R$ 10 mi
    { codccu: "Y", pessoas: 100, faturamento: 4_000_000 },
    { codccu: "Z", pessoas: 100, faturamento: 5_000_000 },
  ];
  const r = ratearAdm(pool(60_000_000, 40_000_000), base); // R$ 600 mil de folha e R$ 400 mil de provisoes, em centavos
  assert.equal(PESO_PESSOAS_PADRAO, 0.6);
  perto(r.pesosUsados.pessoas, 0.6);
  perto(r.pesosUsados.faturamento, 0.4);
  perto(r.totais.pessoas, 250);
  perto(r.totais.faturamento, 10_000_000);
  const por = (c: string) => r.contratos.find((x) => x.codccu === c)!;
  perto(por("X").pctPessoas, 0.2);
  perto(por("X").pctFaturamento, 0.1);
  perto(por("X").peso, 0.16);
  perto(por("Y").peso, 0.4);
  perto(por("Z").peso, 0.44);
  assert.equal(por("X").centavos.folha, 9_600_000, "16% de R$ 600 mil = R$ 96 mil");
  assert.equal(por("X").centavos.provisoes, 6_400_000, "16% de R$ 400 mil = R$ 64 mil");
  assert.equal(por("X").totalCentavos, 16_000_000);
  assert.equal(por("Y").centavos.folha, 24_000_000);
  assert.equal(por("Y").centavos.provisoes, 16_000_000);
  assert.equal(por("Z").centavos.folha, 26_400_000);
  assert.equal(por("Z").centavos.provisoes, 17_600_000);
  assert.deepEqual(r.distribuido, pool(60_000_000, 40_000_000));
  assert.equal(r.naoDistribuido, 0);
  assert.equal(r.aviso, null);
});

test("ratearAdm: o mesmo contrato com o mesmo faturamento recebe mais quando tem mais gente (e vice-versa); os pesos fecham 100%", () => {
  const r = ratearAdm(pool(10_000), [{ codccu: "1", pessoas: 1, faturamento: 300 }, { codccu: "2", pessoas: 3, faturamento: 100 }]);
  // contrato 1: 0,6 x 25% + 0,4 x 75% = 45%; contrato 2: 0,6 x 75% + 0,4 x 25% = 55%
  assert.deepEqual(r.contratos.map((c) => c.centavos.folha), [4_500, 5_500]);
  perto(r.contratos.reduce((s, c) => s + c.peso, 0), 1);
});

test("ratearAdm: centavos que sobram vao para as maiores sobras, em ordem fixa (R$ 1.000,01 em tres contratos iguais)", () => {
  const base: BaseContrato[] = ["1", "2", "3"].map((c) => ({ codccu: c, pessoas: 1, faturamento: 1 }));
  const r = ratearAdm(pool(100_001), base);
  assert.deepEqual(r.contratos.map((c) => c.centavos.folha), [33_334, 33_334, 33_333]);
  assert.equal(somaDosGrupos(r.distribuido), 100_001);
  // a ordem em que a base chega nao muda o resultado
  const r2 = ratearAdm(pool(100_001), [...base].reverse());
  assert.deepEqual(r2.contratos.map((c) => [c.codccu, c.centavos.folha]), r.contratos.map((c) => [c.codccu, c.centavos.folha]));
});

test("ratearAdm: o peso das pessoas fica entre 0 e 1 (acima, abaixo e NaN voltam ao limite ou ao padrao)", () => {
  const base: BaseContrato[] = [{ codccu: "1", pessoas: 1, faturamento: 300 }, { codccu: "2", pessoas: 3, faturamento: 100 }];
  const so = (pp: number) => ratearAdm(pool(10_000), base, pp).contratos.map((c) => c.centavos.folha);
  assert.deepEqual(so(1), [2_500, 7_500], "so' pessoas: 25% e 75%");
  assert.deepEqual(so(0), [7_500, 2_500], "so' faturamento: 75% e 25%");
  assert.deepEqual(so(2), so(1), "acima de 1 vale 1");
  assert.deepEqual(so(-1), so(0), "abaixo de 0 vale 0");
  assert.deepEqual(so(Number.NaN), so(0.6), "NaN volta ao padrao");
  assert.deepEqual(so(0.6), [4_500, 5_500]);
});

test("ratearAdm: sem faturamento em todos os contratos usa so' as pessoas; sem pessoas usa so' o faturamento; sem nenhum, nada e' dividido", () => {
  const semFat = ratearAdm(pool(10_000), [{ codccu: "1", pessoas: 3, faturamento: 0 }, { codccu: "2", pessoas: 1, faturamento: 0 }]);
  assert.deepEqual(semFat.pesosUsados, { pessoas: 1, faturamento: 0 });
  assert.deepEqual(semFat.contratos.map((c) => c.centavos.folha), [7_500, 2_500]);
  assert.match(semFat.aviso ?? "", /faturou/);
  assert.equal(semFat.naoDistribuido, 0);

  const semPessoas = ratearAdm(pool(10_000), [{ codccu: "1", pessoas: 0, faturamento: 100 }, { codccu: "2", pessoas: 0, faturamento: 300 }]);
  assert.deepEqual(semPessoas.pesosUsados, { pessoas: 0, faturamento: 1 });
  assert.deepEqual(semPessoas.contratos.map((c) => c.centavos.folha), [2_500, 7_500]);
  assert.match(semPessoas.aviso ?? "", /pessoas/);
  assert.equal(semPessoas.naoDistribuido, 0);

  const nada = ratearAdm(pool(10_000, 500), [{ codccu: "1", pessoas: 0, faturamento: 0 }]);
  assert.equal(nada.contratos.length, 0, "contrato sem pessoas e sem faturamento fica de fora");
  assert.equal(nada.naoDistribuido, 10_500, "o custo todo fica sem destino");
  assert.equal(somaDosGrupos(nada.distribuido), 0);
  assert.match(nada.aviso ?? "", /nada foi dividido/);

  const vazio = ratearAdm(pool(10_000), []);
  assert.equal(vazio.naoDistribuido, 10_000);
  assert.equal(vazio.contratos.length, 0);
});

test("ratearAdm: valor negativo de pessoas ou faturamento conta como zero e o mesmo centro repetido na base se soma", () => {
  const r = ratearAdm(pool(10_000), [
    { codccu: "1", pessoas: -5, faturamento: 100 }, // pessoas negativas contam 0
    { codccu: "2", pessoas: 2, faturamento: 100 },
    { codccu: "2", pessoas: 2, faturamento: 100 }, // repetido: soma (4 pessoas e 200 de faturamento)
  ]);
  assert.deepEqual(r.contratos.map((c) => [c.codccu, c.pessoas, c.faturamento]), [["1", 0, 100], ["2", 4, 200]]);
  // contrato 1: 0,4 x 1/3 = 13,33%; contrato 2: 0,6 x 100% + 0,4 x 2/3 = 86,67% (o centavo que sobra vai para a maior sobra)
  assert.deepEqual(r.contratos.map((c) => c.centavos.folha), [1_333, 8_667]);
  assert.equal(r.naoDistribuido, 0);
});

test("ratearAdm: cada grupo (folha, provisoes, pro-labore, PJ) e' dividido sozinho e fecha sozinho, inclusive valor negativo", () => {
  const base: BaseContrato[] = [{ codccu: "1", pessoas: 1, faturamento: 1 }, { codccu: "2", pessoas: 1, faturamento: 1 }, { codccu: "3", pessoas: 1, faturamento: 1 }];
  const r = ratearAdm(pool(100_001, 50_000, 2, -100), base);
  assert.deepEqual(r.distribuido, pool(100_001, 50_000, 2, -100));
  assert.deepEqual(r.contratos.map((c) => c.centavos.prolabore), [1, 1, 0], "2 centavos entre tres: os dois primeiros levam");
  igual(r.contratos.reduce((s, c) => s + c.centavos.pj, 0), -100, "PJ negativo (estorno) tambem fecha");
  for (const c of r.contratos) assert.equal(c.totalCentavos, somaDosGrupos(c.centavos));
});

test("ratearAdm: em muitos cenarios a soma dos contratos e' exatamente o custo dos nucleos, grupo a grupo, e os pesos somam 100%", () => {
  let estado = 11; // gerador deterministico (mulberry32): o teste repete sempre igual
  const aleatorio = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let comDestino = 0;
  let semDestino = 0;
  for (let i = 0; i < 2000; i++) {
    const n = Math.floor(aleatorio() * 8); // 0 a 7 contratos
    const base: BaseContrato[] = Array.from({ length: n }, (_, k) => ({
      codccu: String(100 + Math.floor(aleatorio() * 6) * 7 + (k % 2)), // alguns centros se repetem
      pessoas: aleatorio() < 0.2 ? 0 : Math.round(aleatorio() * 400) / 4,
      faturamento: aleatorio() < 0.2 ? 0 : Math.round(aleatorio() * 100_000_000) / 100,
    }));
    const p = pool(
      Math.round(aleatorio() * 1e8) - (aleatorio() < 0.1 ? 5e7 : 0), // pode ser negativo
      Math.round(aleatorio() * 1e7),
      aleatorio() < 0.5 ? 0 : Math.round(aleatorio() * 1e6),
      Math.round(aleatorio() * 1e6),
    );
    const pp = [0, 0.3, 0.6, 1][i % 4];
    const r = ratearAdm(p, base, pp);
    if (r.contratos.some((c) => c.peso > 0)) {
      comDestino++;
      for (const g of GRUPOS_RATEIO) igual(r.distribuido[g.id], p[g.id], `${g.id} no cenario ${i}`);
      igual(r.naoDistribuido, 0, `nao distribuido no cenario ${i}`);
      perto(r.contratos.reduce((s, c) => s + c.peso, 0), 1, `pesos no cenario ${i}`);
      for (const c of r.contratos) {
        igual(c.totalCentavos, somaDosGrupos(c.centavos), `total do contrato ${c.codccu} no cenario ${i}`);
        assert.ok(c.pctPessoas >= 0 && c.pctPessoas <= 1 + 1e-12 && c.pctFaturamento >= 0 && c.pctFaturamento <= 1 + 1e-12);
      }
      igual(r.contratos.reduce((s, c) => s + c.totalCentavos, 0), somaDosGrupos(p), `soma dos contratos no cenario ${i}`);
    } else {
      semDestino++;
      igual(somaDosGrupos(r.distribuido), 0, `nada distribuido no cenario ${i}`);
      igual(r.naoDistribuido, somaDosGrupos(p), `tudo sem destino no cenario ${i}`);
    }
  }
  assert.ok(comDestino > 1000 && semDestino > 0, `o teste exercitou os dois caminhos (${comDestino} com destino, ${semDestino} sem)`);
});

test("centavosDaFolha: cada componente em centavos inteiros, somado no seu grupo", () => {
  const c: Componentes = { ...zerar(), liquido: 1000.1, rescisao: 0.05, inss: 10.01, provFerias: 3.33, provTerco: 1.11, prov13: 2.22, proLabore: 7.77 };
  assert.deepEqual(centavosDaFolha(c), { folha: 101_016, provisoes: 666, prolabore: 777, pj: 0 });
  assert.deepEqual(centavosDaFolha(zerar()), gruposZerados());
});

// ---------------------------------------------------------------- montarRateioAdm: do custo ja dividido pelo timesheet ao resultado da tela

type CltEntrada = EntradaRateioAdm["clt"][number];
type PjEntrada = EntradaRateioAdm["pj"][number];
const clt = (codccu: string, mes: string, valores: Partial<Componentes>, pct: number | null = null): CltEntrada => ({ linha: { ...zerar(), ...valores, codccu, mes }, pct });
const pjl = (codccu: string, mes: string, valor: number, pct: number | null = null): PjEntrada => ({ linha: { codccu, mes, valor }, pct });

const CENTROS = new Map<string, CentroDaFicha>([
  ["13", { nome: "ADM A", tipo: "ADMINISTRATIVO" }],
  ["14", { nome: "ADM B", tipo: "ADMINISTRATIVO" }],
  ["100", { nome: "Contrato C1", tipo: "CONTRATO" }],
  ["200", { nome: "Contrato C2", tipo: "CONTRATO" }],
  ["300", { nome: "Admin fora", tipo: "ADMINISTRATIVO" }], // administrativo que NAO e' um dos nucleos: nao entra no custo e nao recebe
]);
const ORIGENS = new Map<string, string>([["13", "ADM A"], ["14", "ADM B"]]);
// faturamento bruto por mes: ago, set, out (o de "13" e "300" nao conta: nao sao contratos)
const FATURAMENTO = new Map<string, number[]>([
  ["100", [400_000, 0, 0]],
  ["200", [600_000, 500_000, 0]],
  ["300", [50_000, 0, 0]],
  ["13", [1_000, 0, 0]],
]);
const MESES = ["2026-08", "2026-09", "2026-10"];
const entrada = (extra: Partial<EntradaRateioAdm> = {}): EntradaRateioAdm => ({
  meses: MESES,
  clt: [
    // agosto: o custo que fica nos nucleos ADM (folha 3.000,50 · provisoes 100,00 · pro-labore 500,00)
    clt("13", "2026-08", { liquido: 2000, inss: 500.5, provFerias: 100 }),
    clt("14", "2026-08", { liquido: 500, proLabore: 500 }),
    // agosto: gente nos contratos (C1: meia pessoa dividida + uma inteira = 1,5; C2: 1)
    clt("100", "2026-08", { liquido: 1000 }, 0.5),
    clt("100", "2026-08", { liquido: 800 }),
    clt("200", "2026-08", { liquido: 900 }),
    // agosto: administrativo fora dos nucleos (fica onde esta)
    clt("300", "2026-08", { liquido: 400 }),
    // setembro: so' folha de nucleo e uma pessoa em C1
    clt("13", "2026-09", { liquido: 1000 }),
    clt("100", "2026-09", { liquido: 700 }),
  ],
  pj: [pjl("14", "2026-08", 700.25), pjl("300", "2026-08", 150.5), pjl("100", "2026-08", 999)],
  origens: ORIGENS,
  centros: CENTROS,
  faturamento: FATURAMENTO,
  ...extra,
});

test("montarRateioAdm: agosto confere a mao - custo dos nucleos, pesos 52% e 48%, grupo a grupo, soma igual ao custo", () => {
  const meses = montarRateioAdm(entrada());
  assert.deepEqual(meses.map((m) => m.mes), ["2026-08", "2026-09"], "outubro nao tem folha: fica de fora");
  const ago = meses[0];
  assert.deepEqual(ago.pool, { folha: 3000.5, provisoes: 100, prolabore: 500, pj: 700.25, total: 4300.75 });
  assert.deepEqual(ago.origens.map((o) => [o.codccu, o.nome, o.total]), [["13", "ADM A", 2600.5], ["14", "ADM B", 1700.25]]);
  assert.deepEqual(ago.origens[1], { codccu: "14", nome: "ADM B", folha: 500, provisoes: 0, prolabore: 500, pj: 700.25, total: 1700.25 });
  assert.deepEqual(ago.contratos.map((c) => c.codccu), ["100", "200"], "so' contratos recebem: nucleo ADM e administrativo fora dos nucleos nao");
  perto(ago.totais.pessoas, 2.5);
  perto(ago.totais.faturamento, 1_000_000);
  const [c1, c2] = ago.contratos;
  assert.equal(c1.nome, "Contrato C1");
  perto(c1.pessoas, 1.5);
  perto(c1.pctPessoas, 0.6);
  perto(c1.pctFaturamento, 0.4);
  perto(c1.peso, 0.52);
  perto(c2.peso, 0.48);
  // 0,52 e 0,48 de cada grupo, em centavos inteiros: folha 156.026 / 144.024 · provisoes 5.200 / 4.800 · pro-labore 26.000 / 24.000 · PJ 36.413 / 33.612
  assert.deepEqual([c1.folha, c1.provisoes, c1.prolabore, c1.pj, c1.valor], [1560.26, 52, 260, 364.13, 2236.39]);
  assert.deepEqual([c2.folha, c2.provisoes, c2.prolabore, c2.pj, c2.valor], [1440.24, 48, 240, 336.12, 2064.36]);
  assert.equal(ago.distribuido, 4300.75);
  assert.equal(ago.diferenca, 0, "a soma dos contratos e' o custo dos nucleos");
  assert.equal(ago.aviso, null);
  assert.deepEqual(ago.foraDoRateio, [{ codccu: "300", nome: "Admin fora", total: 550.5 }], "CLT 400,00 + PJ 150,50 do administrativo fora dos nucleos ficam onde estao");
  // o PJ lancado direto num contrato (999) nao entra no custo dos nucleos
  assert.equal(ago.pool.pj, 700.25);
});

test("montarRateioAdm: contrato so' com pessoas e contrato so' com faturamento tambem recebem (cada um pela sua parcela)", () => {
  const set = montarRateioAdm(entrada())[1];
  assert.deepEqual(set.pool, { folha: 1000, provisoes: 0, prolabore: 0, pj: 0, total: 1000 });
  assert.deepEqual(set.contratos.map((c) => [c.codccu, c.pessoas, c.pctPessoas, c.faturamento, c.pctFaturamento]), [["100", 1, 1, 0, 0], ["200", 0, 0, 500_000, 1]]);
  perto(set.contratos[0].peso, 0.6);
  perto(set.contratos[1].peso, 0.4);
  assert.deepEqual(set.contratos.map((c) => c.valor), [600, 400]);
  assert.equal(set.diferenca, 0);
  assert.deepEqual(set.foraDoRateio, []);
});

test("montarRateioAdm: o peso das pessoas escolhido na tela vale (100% pessoas = so' a parcela de pessoas)", () => {
  const ago = montarRateioAdm(entrada({ pesoPessoas: 1 }))[0];
  perto(ago.pesosUsados.pessoas, 1);
  perto(ago.pesosUsados.faturamento, 0);
  assert.deepEqual(ago.contratos.map((c) => c.valor), [2580.45, 1720.3], "60% e 40% do custo");
  assert.equal(ago.diferenca, 0);
});

test("montarRateioAdm: mes sem contrato com pessoas ou faturamento deixa o custo nos nucleos e avisa (diferenca = o custo todo)", () => {
  const meses = montarRateioAdm({ ...entrada(), faturamento: new Map(), clt: [clt("13", "2026-08", { liquido: 1000 })], pj: [] });
  assert.equal(meses.length, 1);
  assert.deepEqual(meses[0].contratos, []);
  assert.equal(meses[0].distribuido, 0);
  assert.equal(meses[0].diferenca, 1000);
  assert.match(meses[0].aviso ?? "", /nada foi dividido/);
});

test("montarRateioAdm: sem custo nos nucleos nao ha o que dividir (mes so' com contratos nao entra)", () => {
  const meses = montarRateioAdm({ ...entrada(), clt: [clt("100", "2026-08", { liquido: 1000 })], pj: [] });
  assert.equal(meses.length, 1, "o mes tem folha, mas nada nos nucleos");
  assert.equal(meses[0].pool.total, 0);
  assert.deepEqual(meses[0].contratos.map((c) => c.valor), [0, 0]);
  assert.equal(meses[0].diferenca, 0);
  assert.deepEqual(montarRateioAdm({ ...entrada(), clt: [], pj: [] }), [], "sem folha nenhuma: nada");
});

test("montarRateioAdm: centro sem ficha conta como contrato (recebe) e a linha de outro mes ou fora da lista de meses e' ignorada", () => {
  const meses = montarRateioAdm({
    ...entrada(),
    clt: [clt("13", "2026-08", { liquido: 1000 }), clt("999", "2026-08", { liquido: 100 }), clt("13", "2027-01", { liquido: 5000 })],
    pj: [],
    faturamento: new Map(),
  });
  assert.equal(meses.length, 1);
  assert.deepEqual(meses[0].contratos.map((c) => [c.codccu, c.nome, c.valor]), [["999", "CCU 999", 1000]]);
  assert.equal(meses[0].pool.total, 1000, "janeiro de 2027 nao esta na lista de meses");
});

// ---------------------------------------------------------------- movimentosDoRateioAdm: o que o Resultado Operacional aplica (sai dos nucleos, entra nos contratos, soma zero)

const centavosDos = (xs: ReadonlyArray<{ valor: number }>) => xs.reduce((s, x) => s + Math.round(x.valor * 100), 0);

test("movimentosDoRateioAdm: o custo sai dos nucleos e entra nos contratos, e a soma de cada mes e' exatamente zero centavos", () => {
  const mov = movimentosDoRateioAdm(montarRateioAdm(entrada()));
  const ago = mov.filter((m) => m.mes === "2026-08");
  assert.deepEqual(ago.map((m) => [m.codccu, m.valor]), [["13", -2600.5], ["14", -1700.25], ["100", 2236.39], ["200", 2064.36]]);
  assert.equal(centavosDos(ago), 0);
  const set = mov.filter((m) => m.mes === "2026-09");
  assert.deepEqual(set.map((m) => [m.codccu, m.valor]), [["13", -1000], ["100", 600], ["200", 400]]);
  assert.equal(centavosDos(set), 0);
  assert.equal(mov.some((m) => m.mes === "2026-10"), false, "mes sem folha nao tem movimento");
  assert.ok(mov.every((m) => m.valor !== 0), "valor zero nao vira movimento");
  assert.ok(!mov.some((m) => m.codccu === "300"), "administrativo fora dos nucleos nao perde nem recebe");
});

test("movimentosDoRateioAdm: mes em que nenhum contrato pode receber nao move nada (o custo fica nos nucleos) e lista vazia nao gera movimento", () => {
  const sem = montarRateioAdm({ ...entrada(), faturamento: new Map(), clt: [clt("13", "2026-08", { liquido: 1000 })], pj: [] });
  assert.equal(sem[0].diferenca, 1000, "a aba avisa que nada foi dividido");
  assert.deepEqual(movimentosDoRateioAdm(sem), []);
  assert.deepEqual(movimentosDoRateioAdm([]), []);
});

test("movimentosDoRateioAdm: se o que sai e o que entra nao fecham ao centavo, o mes nao move nada (o total da empresa nunca muda)", () => {
  const [ago] = montarRateioAdm(entrada());
  const quebrado = { ...ago, contratos: ago.contratos.map((c, i) => (i === 0 ? { ...c, valor: c.valor + 0.01 } : c)) };
  assert.deepEqual(movimentosDoRateioAdm([quebrado]), []);
  assert.ok(movimentosDoRateioAdm([ago]).length > 0, "o mesmo mes, sem o centavo a mais, move");
});

test("movimentosDoRateioAdm: em muitos cenarios a soma dos movimentos de cada mes e' exatamente zero e o que sai e' o custo dos nucleos", () => {
  let estado = 5; // gerador deterministico (mulberry32): o teste repete sempre igual
  const aleatorio = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const codigos = ["13", "14", "100", "200", "300", "999"];
  const dinheiro = (maximo: number) => Math.round(aleatorio() * maximo * 100) / 100; // R$ com centavos exatos
  let comMovimento = 0;
  for (let i = 0; i < 400; i++) {
    const folha: CltEntrada[] = Array.from({ length: Math.floor(aleatorio() * 14) }, () =>
      clt(codigos[Math.floor(aleatorio() * codigos.length)], MESES[Math.floor(aleatorio() * MESES.length)], { liquido: dinheiro(50_000), inss: dinheiro(5_000), provFerias: dinheiro(2_500), proLabore: aleatorio() < 0.2 ? dinheiro(30_000) : 0 }, aleatorio() < 0.3 ? 0.5 : null),
    );
    const pjs: PjEntrada[] = Array.from({ length: Math.floor(aleatorio() * 5) }, () => pjl(codigos[Math.floor(aleatorio() * codigos.length)], MESES[Math.floor(aleatorio() * MESES.length)], dinheiro(40_000)));
    const faturamento = new Map<string, number[]>(["100", "200", "999"].map((c): [string, number[]] => [c, MESES.map(() => (aleatorio() < 0.3 ? 0 : dinheiro(1_000_000)))]));
    const rateios = montarRateioAdm({ ...entrada(), clt: folha, pj: pjs, faturamento, pesoPessoas: [0, 0.3, 0.6, 1][i % 4] });
    const mov = movimentosDoRateioAdm(rateios);
    for (const m of rateios) {
      const doMes = mov.filter((x) => x.mes === m.mes);
      assert.equal(centavosDos(doMes), 0, `soma de ${m.mes} no cenario ${i}`);
      if (doMes.length > 0) {
        assert.equal(-centavosDos(doMes.filter((x) => x.valor < 0)), Math.round(m.pool.total * 100), `o que sai dos nucleos em ${m.mes} no cenario ${i}`);
        assert.ok(doMes.every((x) => (x.codccu === "13" || x.codccu === "14" ? x.valor < 0 : x.valor > 0)), `so' os nucleos perdem e so' os contratos recebem no cenario ${i}`);
      }
    }
    if (mov.length > 0) comMovimento++;
  }
  assert.ok(comMovimento > 100, `o teste exercitou meses com movimento (${comMovimento} cenarios)`);
});

// ---------------------------------------------------------------- mes em aberto: o faturamento incompleto nao distorce a divisao

test("montarRateioAdm: no mes em aberto a parcela do faturamento usa a proporcao do ultimo mes fechado (as pessoas continuam sendo as do proprio mes)", () => {
  const fechado = montarRateioAdm(entrada())[1];
  assert.deepEqual(fechado.contratos.map((c) => c.valor), [600, 400], "setembro fechado: pelo faturamento dele (so' C2 faturou)");
  assert.equal(fechado.faturamentoDe, null);
  const aberto = montarRateioAdm(entrada({ mesesAbertos: ["2026-09"] }))[1];
  assert.equal(aberto.faturamentoDe, "2026-08", "a referencia e' agosto, o ultimo mes fechado antes de setembro");
  // pessoas de setembro: so' C1 (100%); faturamento de agosto: C1 40% e C2 60% -> peso C1 = 0,6 x 100% + 0,4 x 40% = 76% · C2 = 0,4 x 60% = 24%
  assert.deepEqual(aberto.contratos.map((c) => [c.codccu, c.valor]), [["100", 760], ["200", 240]]);
  assert.deepEqual(aberto.contratos.map((c) => c.faturamento), [400_000, 600_000], "mostra o faturamento de referencia");
  perto(aberto.totais.faturamento, 1_000_000);
  assert.equal(aberto.distribuido, 1000);
  assert.equal(aberto.diferenca, 0);
  assert.equal(montarRateioAdm(entrada({ mesesAbertos: ["2026-09"] }))[0].faturamentoDe, null, "o mes fechado nao muda");
});

test("montarRateioAdm: mes aberto sem mes fechado antes (ou sem faturamento nele) usa o proprio faturamento", () => {
  const padrao = montarRateioAdm(entrada());
  const primeiroAberto = montarRateioAdm(entrada({ mesesAbertos: ["2026-08"] }));
  assert.equal(primeiroAberto[0].faturamentoDe, null, "agosto e' o primeiro mes: nao ha mes anterior");
  assert.deepEqual(primeiroAberto.map((m) => m.contratos.map((c) => c.valor)), padrao.map((m) => m.contratos.map((c) => c.valor)));
  const doisAbertos = montarRateioAdm(entrada({ mesesAbertos: ["2026-08", "2026-09"] }));
  assert.equal(doisAbertos[1].faturamentoDe, null, "agosto tambem esta aberto: nao serve de referencia");
  assert.deepEqual(doisAbertos[1].contratos.map((c) => c.valor), [600, 400]);
  const semFaturamentoNaReferencia = montarRateioAdm({ ...entrada({ mesesAbertos: ["2026-09"] }), faturamento: new Map([["100", [0, 500_000, 0]], ["200", [0, 0, 0]]]) });
  assert.equal(semFaturamentoNaReferencia[1].faturamentoDe, null, "agosto fechado mas sem faturamento nenhum: nao serve de referencia");
  assert.deepEqual(semFaturamentoNaReferencia[1].contratos.map((c) => [c.codccu, c.faturamento]), [["100", 500_000]]);
});

test("montarRateioAdm: dois meses em aberto seguidos usam o mesmo mes fechado de referencia", () => {
  const meses = montarRateioAdm({
    ...entrada({ mesesAbertos: ["2026-09", "2026-10"] }),
    clt: [...entrada().clt, clt("13", "2026-10", { liquido: 1000 }), clt("100", "2026-10", { liquido: 700 })],
  });
  assert.deepEqual(meses.map((m) => m.mes), ["2026-08", "2026-09", "2026-10"]);
  assert.deepEqual(meses.map((m) => m.faturamentoDe), [null, "2026-08", "2026-08"], "outubro pula setembro (aberto) e volta a agosto (fechado)");
  assert.deepEqual(meses[2].contratos.map((c) => [c.codccu, c.valor]), [["100", 760], ["200", 240]]);
});

test("movimentosDoRateioAdm: com meses em aberto a soma de cada mes continua exatamente zero e o custo dos nucleos e' todo distribuido", () => {
  let estado = 11;
  const aleatorio = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const codigos = ["13", "14", "100", "200", "300", "999"];
  const dinheiro = (maximo: number) => Math.round(aleatorio() * maximo * 100) / 100;
  let comReferencia = 0;
  for (let i = 0; i < 300; i++) {
    const folha: CltEntrada[] = Array.from({ length: 4 + Math.floor(aleatorio() * 12) }, () =>
      clt(codigos[Math.floor(aleatorio() * codigos.length)], MESES[Math.floor(aleatorio() * MESES.length)], { liquido: dinheiro(50_000), inss: dinheiro(5_000), provFerias: dinheiro(2_500) }, aleatorio() < 0.3 ? 0.5 : null),
    );
    const faturamento = new Map<string, number[]>(["100", "200", "999"].map((c): [string, number[]] => [c, MESES.map(() => (aleatorio() < 0.3 ? 0 : dinheiro(1_000_000)))]));
    const mesesAbertos = MESES.filter(() => aleatorio() < 0.5);
    const rateios = montarRateioAdm({ ...entrada(), clt: folha, pj: [], faturamento, mesesAbertos, pesoPessoas: [0.3, 0.6, 1][i % 3] });
    const mov = movimentosDoRateioAdm(rateios);
    for (const m of rateios) {
      assert.equal(centavosDos(mov.filter((x) => x.mes === m.mes)), 0, `soma de ${m.mes} no cenario ${i}`);
      if (m.faturamentoDe) {
        comReferencia++;
        assert.ok(mesesAbertos.includes(m.mes) && !mesesAbertos.includes(m.faturamentoDe) && m.faturamentoDe < m.mes, `referencia de ${m.mes} no cenario ${i}`);
      }
      if (m.contratos.length > 0) assert.equal(m.diferenca, 0, `o custo todo e' distribuido em ${m.mes} no cenario ${i}`);
    }
  }
  assert.ok(comReferencia > 50, `o teste exercitou meses com referencia (${comReferencia})`);
});
