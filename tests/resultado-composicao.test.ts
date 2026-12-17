// Impostos da empresa nos contratos e composicao do Resultado Operacional (PURO): PIS e COFINS divididos pela receita de cada mes, demais impostos no ADM Financeiro, tudo em centavos
// inteiros (a soma da empresa nao muda), e a composicao (receita -> custos por tipo -> impostos -> pessoal com timesheet e rateio ADM -> resultado) que fecha com `resumir`.
// Dados inventados (nenhum nome, valor ou codigo de pessoa ou empresa reais).

import { test } from "node:test";
import assert from "node:assert/strict";
import { contratosNaBase, type ContaDoContrato, type ContratoCusto } from "../src/lib/custos/agregacao";
import { juntarCentros, resumir, somaInformativa, somarSeries, type FichaDoCentro, type LinhaDoResultado, type Opcoes } from "../src/lib/resultado/calculo";
import { comparacoesPossiveis, custosPorGrupo, maioresAltas, montarComposicao, type Composicao } from "../src/lib/resultado/composicao";
import { CODIGOS_OUTROS_IMPOSTOS, CODIGOS_PIS_COFINS, redistribuirImpostos, type ImpostosLancados } from "../src/lib/resultado/impostos";
import { montarLinhas, type CentroDaApi } from "../src/lib/resultado/montar";

const MESES = ["2026-01", "2026-02"];
const LIQ: Opcoes = { liquida: true, comPessoal: true };
const BRUTA: Opcoes = { liquida: false, comPessoal: true };
const SEM_PESSOAL: Opcoes = { liquida: true, comPessoal: false };

const emCentavos = (v: number) => Math.round(v * 100);
const somaCentavos = (xs: ReadonlyArray<number>) => xs.reduce((s, v) => s + emCentavos(v), 0);
/** Igualdade em centavos (sem diferenca entre 0 e -0 nem ruido de ponto flutuante). */
const igualCentavos = (a: number, b: number, msg?: string) => assert.equal(emCentavos(a), emCentavos(b), `${msg ?? ""} ${a} != ${b}`);

// ---------------------------------------------------------------- a regra dos impostos

test("impostos: PIS e COFINS divididos pela receita do mes; os demais impostos vao para o ADM Financeiro; a soma de cada mes nao muda", () => {
  const lancados = new Map<string, ImpostosLancados>([
    ["A1", { pisCofins: [1000, 500], outros: [100, 0] }],
    ["C1", { pisCofins: [30, 0], outros: [0, 0] }],
  ]);
  const receita = new Map<string, number[]>([["C1", [3000, 1000]], ["C2", [1000, 1000]], ["A1", [0, 0]]]);
  const r = redistribuirImpostos({ nMeses: 2, lancados, receita, financeiro: "FIN" });
  const de = (cc: string) => r.get(cc)!;
  assert.deepEqual(de("C1").rateado, [772.5, 250], "75% de R$ 1.030 em janeiro; 50% de R$ 500 em fevereiro");
  assert.deepEqual(de("C2").rateado, [257.5, 250]);
  assert.deepEqual(de("FIN").rateado, [100, 0], "IRPJ e afins vao para o ADM Financeiro");
  assert.deepEqual(de("A1").rateado, [0, 0], "o ADM que tinha o imposto lancado fica sem ele");
  assert.deepEqual(de("A1").lancado, [1100, 500], "o lancado e' o que o Senior tem");
  assert.deepEqual(de("C1").lancado, [30, 0]);
  const todos = Array.from(r.values());
  for (let i = 0; i < 2; i++) assert.equal(somaCentavos(todos.map((x) => x.rateado[i])), somaCentavos(todos.map((x) => x.lancado[i])), `soma do mes ${i}`);
});

test("impostos: mes sem receita nao divide o PIS e a COFINS (ficam onde foram lancados); os demais impostos vao igual para o ADM Financeiro", () => {
  const lancados = new Map<string, ImpostosLancados>([["A1", { pisCofins: [400, 0], outros: [50, 70] }]]);
  const receita = new Map<string, number[]>([["C1", [0, 1000]]]);
  const r = redistribuirImpostos({ nMeses: 2, lancados, receita, financeiro: "FIN" });
  assert.deepEqual(r.get("A1")!.rateado, [400, 0], "janeiro: ninguem faturou, o PIS e a COFINS ficam no ADM");
  assert.deepEqual(r.get("FIN")!.rateado, [50, 70]);
  assert.deepEqual(r.get("C1")!.rateado, [0, 0]);
});

test("impostos: credito (valor negativo) tambem e' dividido, e o centavo que sobra vai para quem tem a maior sobra", () => {
  const lancados = new Map<string, ImpostosLancados>([["A1", { pisCofins: [-100, 0.05], outros: [-10, 0] }]]);
  const receita = new Map<string, number[]>([["C1", [1000, 1000]], ["C2", [1000, 1000]], ["C3", [1000, 1000]]]);
  const r = redistribuirImpostos({ nMeses: 2, lancados, receita, financeiro: "FIN" });
  assert.equal(somaCentavos(["C1", "C2", "C3"].map((c) => r.get(c)!.rateado[0])), -10000, "R$ -100 em tres partes: -33,33 -33,33 -33,34");
  assert.deepEqual(r.get("FIN")!.rateado, [-10, 0]);
  const centavosFev = ["C1", "C2", "C3"].map((c) => emCentavos(r.get(c)!.rateado[1]));
  assert.equal(centavosFev.reduce((s, v) => s + v, 0), 5, "R$ 0,05 em tres partes: 2 + 2 + 1 centavos, sem perder nem criar nenhum");
  assert.ok(centavosFev.every((v) => v >= 1 && v <= 2));
});

test("impostos: a soma de cada mes e' sempre a mesma de antes, com muitos centros, centavos quebrados, creditos e meses sem receita", () => {
  let semente = 20261217;
  const sorteio = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  const centros = ["A", "B", "C", "D", "E", "F", "G"];
  const n = 24;
  const lancados = new Map<string, ImpostosLancados>();
  const receita = new Map<string, number[]>();
  centros.forEach((cc, k) => {
    const valor = (grande: number) => Math.round((sorteio() - 0.2) * grande) / 100; // alguns negativos
    lancados.set(cc, { pisCofins: Array.from({ length: n }, () => valor(1_000_000)), outros: Array.from({ length: n }, () => valor(300_000)) });
    if (k >= 2) receita.set(cc, Array.from({ length: n }, (_, i) => (i % 7 === 3 ? 0 : Math.round(sorteio() * 5_000_000) / 100)));
  });
  const r = redistribuirImpostos({ nMeses: n, lancados, receita, financeiro: "G" });
  const todos = Array.from(r.values());
  for (let i = 0; i < n; i++) assert.equal(somaCentavos(todos.map((x) => x.rateado[i])), somaCentavos(todos.map((x) => x.lancado[i])), `mes ${i}`);
  for (const x of todos) for (const v of [...x.lancado, ...x.rateado]) assert.ok(Number.isFinite(v) && !Object.is(v, -0), "sem NaN nem -0");
});

test("impostos: contas que contam como imposto da empresa (o que e' retido fica de fora, como no custo)", () => {
  assert.deepEqual([...CODIGOS_PIS_COFINS].sort((a, b) => a - b), [165, 168]);
  assert.deepEqual([...CODIGOS_OUTROS_IMPOSTOS].sort((a, b) => a - b), [145, 147, 148, 149, 152, 153, 166, 169]);
  for (const retido of [150, 151, 167]) assert.ok(!CODIGOS_OUTROS_IMPOSTOS.includes(retido), `a conta ${retido} (retida) nao entra`);
});

// ---------------------------------------------------------------- dados inventados: 2 contratos, 1 ADM com os impostos e o ADM Financeiro

const mesIso = (m: string) => `${m}-01T00:00:00.000Z`;
const conta = (nome: string, codigo: number | null, grupoCodigo: string, grupoNome: string, valores: number[]): ContaDoContrato => ({
  contaFinanceira: nome, codigo, grupoCodigo, grupoNome, reembolsavel: false,
  total: valores.reduce((s, v) => s + v, 0),
  meses: valores.map((valor, i) => ({ competencia: mesIso(MESES[i]), valor })),
});
const MAT = (v: number[]) => conta("Materiais de teste", 21, "201", "Materiais", v);
const TER = (v: number[]) => conta("Serviços de teste", 22, "202", "Serviços de terceiros", v);
const PIS = (v: number[]) => conta("PIS", 168, "215", "Impostos s/ vendas", v);
const COFINS = (v: number[]) => conta("COFINS", 165, "215", "Impostos s/ vendas", v);
const IRPJ = (v: number[]) => conta("IRPJ", 169, "215", "Impostos s/ vendas", v);
const contratoCusto = (codccu: string, nome: string, contas: ContaDoContrato[]): ContratoCusto => ({
  codccu, contrato: codccu, nome, teamId: null, teamName: null, projectName: null, totalGeral: contas.reduce((s, c) => s + c.total, 0), ultimaCompetencia: null, contas,
});

const CUSTOS: ContratoCusto[] = [
  contratoCusto("A1", "ADM teste", [MAT([50, 50]), PIS([200, 120]), COFINS([800, 380]), IRPJ([100, 0])]),
  contratoCusto("C1", "Contrato Um", [MAT([400, 600]), TER([100, 100]), COFINS([30, 0])]),
  contratoCusto("C2", "Contrato Dois", [MAT([200, 300]), conta("Ajuste que zera", 23, "201", "Materiais", [100, -100])]),
];
const LANCADOS = new Map<string, ImpostosLancados>([
  ["A1", { pisCofins: [1000, 500], outros: [100, 0] }],
  ["C1", { pisCofins: [30, 0], outros: [0, 0] }],
]);
const RECEITA = new Map<string, number[]>([["C1", [3000, 1000]], ["C2", [1000, 1000]]]);
const IMPOSTOS = redistribuirImpostos({ nMeses: 2, lancados: LANCADOS, receita: RECEITA, financeiro: "FIN" });

const ficha = (codccu: string, nome: string, tipo: "CONTRATO" | "ADMINISTRATIVO"): FichaDoCentro => ({
  codccu, nome, tipo, status: "ATIVO", area: tipo === "CONTRATO" ? "ENGENHARIA" : "ADMINISTRATIVO", cliente: null, numero: null, objeto: null, vigenciaInicio: null, vigenciaFim: null, valorContrato: null,
});
const centro = (codccu: string, nome: string, tipo: "CONTRATO" | "ADMINISTRATIVO", extra: Partial<CentroDaApi> = {}): CentroDaApi => ({
  ...ficha(codccu, nome, tipo), receita: [0, 0], retencoes: [0, 0], semNota: [0, 0], pessoal: [0, 0], rateioAdm: [0, 0], timesheet: [0, 0],
  impostosEmpresa: IMPOSTOS.has(codccu) ? { pagamento: IMPOSTOS.get(codccu)! } : null, ...extra,
});
// pessoal ja inclui o timesheet e o rateio ADM (como na API): o ADM tinha 500 e 800 e mandou tudo para os contratos
const CENTROS: CentroDaApi[] = [
  centro("A1", "ADM teste", "ADMINISTRATIVO", { pessoal: [0, 0], rateioAdm: [-500, -800] }),
  centro("FIN", "ADM Financeiro teste", "ADMINISTRATIVO"),
  centro("C1", "Contrato Um", "CONTRATO", { receita: [3000, 1000], retencoes: [300, 100], pessoal: [1000, 1200], timesheet: [100, 0], rateioAdm: [300, 400] }),
  centro("C2", "Contrato Dois", "CONTRATO", { receita: [1000, 1000], retencoes: [100, 100], pessoal: [500, 500], timesheet: [-100, 0], rateioAdm: [200, 400] }),
];
const porCodigo = (ls: LinhaDoResultado[], cc: string) => ls.find((l) => l.codccu === cc)!;

test("montar: com 'impostos nos contratos' o custo do centro troca o imposto lancado pela parte dele; a soma da empresa fica igual ao centavo", () => {
  const ligado = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos" });
  assert.deepEqual(porCodigo(ligado, "A1").custo, [50, 50], "sobrou so' o material do ADM");
  assert.deepEqual(porCodigo(ligado, "C1").custo, [1272.5, 950]);
  assert.deepEqual(porCodigo(ligado, "C2").custo, [457.5, 550]);
  assert.deepEqual(porCodigo(ligado, "FIN").custo, [100, 0]);
  assert.deepEqual(porCodigo(ligado, "C1").impostos, [772.5, 250]);
  const desligado = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos", impostosNosContratos: false });
  for (let i = 0; i < 2; i++) assert.equal(somaCentavos(ligado.map((l) => l.custo[i])), somaCentavos(desligado.map((l) => l.custo[i])), `custo da empresa no mes ${i}`);
  igualCentavos(resumir(ligado, [0, 1], LIQ).resultado, resumir(desligado, [0, 1], LIQ).resultado, "resultado da empresa");
});

test("montar: 'onde foram lancados' deixa o custo como o Senior; reembolsavel e base sem dados nao mexem em nada", () => {
  const original = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos", impostosNosContratos: false });
  assert.deepEqual(porCodigo(original, "A1").custo, [1150, 550]);
  assert.deepEqual(porCodigo(original, "C1").custo, [530, 700]);
  assert.deepEqual(porCodigo(original, "C2").custo, [200, 300], "a conta que soma zero no ano nao entra no custo (regra da tela de custos)");
  assert.deepEqual(porCodigo(original, "A1").impostos, [1100, 500], "informa o que esta lancado no ADM");
  assert.deepEqual(porCodigo(original, "C2").impostos, [0, 0]);
  const reembolsavel = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "reembolsavel" });
  assert.equal(porCodigo(reembolsavel, "A1").impostos, undefined, "imposto da empresa nao e' reembolsavel");
  assert.deepEqual(porCodigo(reembolsavel, "A1").custo, [0, 0]);
  const semCompetencia = montarLinhas(CENTROS, CUSTOS, MESES, { base: "competencia", tipo: "todos" });
  assert.equal(porCodigo(semCompetencia, "C1").impostos, undefined, "sem os impostos por competencia do servidor, nada e' trocado");
  assert.deepEqual(porCodigo(semCompetencia, "C1").custo, [530, 700]);
});

test("montar: 'rateio ADM nos nucleos' devolve o custo aos nucleos; a soma do pessoal da empresa nao muda", () => {
  const nosContratos = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos" });
  const nosNucleos = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos", rateioAdmNosContratos: false });
  assert.deepEqual(porCodigo(nosNucleos, "A1").pessoal, [500, 800]);
  assert.deepEqual(porCodigo(nosNucleos, "C1").pessoal, [700, 800]);
  assert.deepEqual(porCodigo(nosNucleos, "C1").rateioAdm, [0, 0]);
  const soma = (ls: LinhaDoResultado[], i: number) => somaCentavos(ls.map((l) => l.pessoal?.[i] ?? 0));
  for (let i = 0; i < 2; i++) assert.equal(soma(nosContratos, i), soma(nosNucleos, i));
  assert.equal(soma(nosContratos, 0), 150_000);
});

test("series somadas levam o timesheet e os impostos; a soma do timesheet e do rateio ADM na empresa e' zero", () => {
  const linhas = montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos" });
  const s = somarSeries(linhas, 2);
  assert.deepEqual(s.timesheet, [0, 0]);
  assert.deepEqual(s.rateioAdm, [0, 0]);
  assert.deepEqual(s.impostos, [1130, 500]);
  assert.equal(somaInformativa(linhas, [0, 1], "impostos"), 1630);
  assert.equal(somaInformativa(linhas, [0], "timesheet"), 0);
  assert.equal(somaInformativa(linhas.filter((l) => l.codccu === "C1"), [0, 1], "rateioAdm"), 700);
  assert.equal("impostos" in somarSeries([{ receita: [1], retencoes: [0], custo: [1], pessoal: null }], 1), false, "sem a informacao nos centros, a soma tambem nao a inventa");
});

test("210 + 230 juntos somam tambem o timesheet e os impostos", () => {
  const base = { receita: [0, 0], retencoes: [0, 0], semNota: [0, 0] };
  const l210: LinhaDoResultado = { ...ficha("210", "MRN 3686 teste", "CONTRATO"), ...base, custo: [100, 100], pessoal: [10, 10], timesheet: [5, 0], rateioAdm: [1, 1], impostos: [20, 0] };
  const l230: LinhaDoResultado = { ...ficha("230", "MRN 3687 LT teste", "CONTRATO"), ...base, receita: [500, 500], retencoes: [50, 50], custo: [10, 10], pessoal: [0, 0], timesheet: [-5, 0], rateioAdm: [0, 0], impostos: [0, 5] };
  const j = juntarCentros([l210, l230]);
  assert.equal(j.length, 1);
  assert.deepEqual(j[0].custo, [110, 110]);
  assert.deepEqual(j[0].timesheet, [0, 0]);
  assert.deepEqual(j[0].impostos, [20, 5]);
});

// ---------------------------------------------------------------- composicao

const valorDe = (c: Composicao, id: string, k = 0) => c.linhas.find((l) => l.id === id)?.valores[k];
const idsDe = (c: Composicao) => c.linhas.map((l) => l.id);
const contratosBase = contratosNaBase(CUSTOS, "pagamento");
const todasLinhas = () => montarLinhas(CENTROS, CUSTOS, MESES, { base: "pagamento", tipo: "todos" });

test("composicao: as linhas fecham com o resultado da tela (receita liquida - custos - impostos - pessoal)", () => {
  const linhas = todasLinhas();
  const c = montarComposicao({ linhas, contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]] });
  const r = resumir(linhas, [0, 1], LIQ);
  assert.equal(valorDe(c, "receita"), 6000);
  assert.equal(valorDe(c, "retencoes"), 600);
  assert.equal(valorDe(c, "receita-liquida"), 5400);
  assert.equal(valorDe(c, "custos"), 1800, "so' fornecedores e operacao, sem os impostos nem a conta que soma zero");
  assert.equal(valorDe(c, "impostos"), 1630);
  assert.equal(valorDe(c, "pessoal"), 3200);
  igualCentavos(valorDe(c, "resultado")!, r.resultado);
  igualCentavos(valorDe(c, "resultado")!, valorDe(c, "receita-liquida")! - valorDe(c, "custos")! - valorDe(c, "impostos")! - valorDe(c, "pessoal")!);
  igualCentavos(valorDe(c, "custos")! + valorDe(c, "impostos")!, r.custo, "custos + impostos = o custo da tela");
  assert.deepEqual(c.base, [5400]);
});

test("composicao: os tipos de custo somam os custos; o pessoal fecha com as pessoas lancadas, o timesheet e o rateio ADM", () => {
  const c = montarComposicao({ linhas: todasLinhas(), contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]] });
  assert.equal(valorDe(c, "custo-201"), 1600, "materiais: 100 + 1.000 + 500 (a conta que soma zero fica de fora)");
  assert.equal(valorDe(c, "custo-202"), 200);
  assert.equal(valorDe(c, "custo-215"), undefined, "os impostos tem linha propria: nao aparecem dentro dos tipos de custo");
  assert.equal(valorDe(c, "custo-demais"), undefined, "nada sobra: os tipos fecham com os custos");
  igualCentavos(valorDe(c, "custo-201")! + valorDe(c, "custo-202")!, valorDe(c, "custos")!);
  assert.equal(valorDe(c, "pessoal-proprio"), 3200);
  assert.equal(valorDe(c, "pessoal-timesheet-recebido"), 100);
  assert.equal(valorDe(c, "pessoal-timesheet-enviado"), -100);
  assert.equal(valorDe(c, "pessoal-rateioAdm-recebido"), 1300);
  assert.equal(valorDe(c, "pessoal-rateioAdm-enviado"), -1300);
  const partes = ["pessoal-proprio", "pessoal-timesheet-recebido", "pessoal-timesheet-enviado", "pessoal-rateioAdm-recebido", "pessoal-rateioAdm-enviado"].map((id) => valorDe(c, id)!);
  igualCentavos(partes.reduce((s, v) => s + v, 0), valorDe(c, "pessoal")!);
});

test("composicao: um contrato so' mostra o timesheet e o rateio ADM com sinal; os tipos de custo fecham com os custos dele", () => {
  const c1 = todasLinhas().filter((l) => l.codccu === "C1");
  const c = montarComposicao({ linhas: c1, contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]] });
  assert.equal(valorDe(c, "custos"), 1200, "1.272,50 + 950 de custo da tela - 1.022,50 de imposto");
  assert.equal(valorDe(c, "impostos"), 1022.5);
  assert.equal(valorDe(c, "custo-201"), 1000);
  assert.equal(valorDe(c, "custo-202"), 200);
  assert.equal(valorDe(c, "pessoal-timesheet"), 100);
  assert.equal(valorDe(c, "pessoal-rateioAdm"), 700);
  assert.equal(valorDe(c, "pessoal-proprio"), 1400);
  igualCentavos(valorDe(c, "pessoal-proprio")! + valorDe(c, "pessoal-timesheet")! + valorDe(c, "pessoal-rateioAdm")!, valorDe(c, "pessoal")!);
  igualCentavos(valorDe(c, "resultado")!, resumir(c1, [0, 1], LIQ).resultado);
});

test("composicao: receita bruta, antes do pessoal e meses sozinhos", () => {
  const linhas = todasLinhas();
  const bruta = montarComposicao({ linhas, contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: BRUTA, periodos: [[0, 1]] });
  assert.ok(!idsDe(bruta).includes("retencoes") && !idsDe(bruta).includes("receita-liquida"));
  igualCentavos(valorDe(bruta, "resultado")!, resumir(linhas, [0, 1], BRUTA).resultado);
  const semPessoal = montarComposicao({ linhas, contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: SEM_PESSOAL, periodos: [[0, 1]] });
  assert.ok(!idsDe(semPessoal).some((id) => id.startsWith("pessoal")));
  igualCentavos(valorDe(semPessoal, "resultado")!, resumir(linhas, [0, 1], SEM_PESSOAL).resultado);
  const mensal = montarComposicao({ linhas, contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0], [1]] });
  assert.deepEqual(mensal.linhas.find((l) => l.id === "receita")!.valores, [4000, 2000]);
  assert.deepEqual(mensal.linhas.find((l) => l.id === "impostos")!.valores, [1130, 500]);
  for (const k of [0, 1]) igualCentavos(valorDe(mensal, "resultado", k)!, resumir(linhas, [k], LIQ).resultado, `mes ${k}`);
});

test("composicao: 'o que mais subiu' acha o aumento em reais entre o periodo anterior e o atual e ignora as saidas negativas", () => {
  const c = montarComposicao({ linhas: todasLinhas(), contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[1], [0]] });
  assert.equal(valorDe(c, "custo-201", 0), 950);
  assert.equal(valorDe(c, "custo-201", 1), 650);
  const altas = maioresAltas(c, 3);
  assert.equal(altas.length, 3);
  assert.equal(altas[0].delta, 300);
  assert.equal(altas[0].rotulo, "Materiais");
  assert.equal(altas[0].pct, 300 / 650);
  assert.deepEqual(altas.map((a) => a.delta), [300, 300, 200]);
  assert.ok(altas.every((a) => !a.rotulo.includes("enviado")), "diminuir o custo enviado nao e' custo que subiu");
  assert.deepEqual(maioresAltas(montarComposicao({ linhas: todasLinhas(), contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]] })), [], "sem periodo anterior nao ha comparacao");
});

test("composicao: tipos de custo sem os impostos nos centros que ja trazem o imposto; com a conta zerada fora, como a tela de custos", () => {
  const todos = custosPorGrupo(contratosBase, MESES, "todos", new Set());
  assert.deepEqual(todos.map((g) => g.codigo).sort(), ["201", "202", "215"]);
  assert.deepEqual(todos.find((g) => g.codigo === "201")!.serie, [650, 950], "a conta que soma zero nao entra");
  const semImpostos = custosPorGrupo(contratosBase, MESES, "todos", new Set(["A1", "C1"]));
  assert.deepEqual(semImpostos.map((g) => g.codigo).sort(), ["201", "202"]);
  assert.deepEqual(custosPorGrupo(contratosBase, MESES, "reembolsavel", new Set()), [], "nenhuma conta de teste e' reembolsavel");
});

test("composicao: 210 + 230 juntos abrem os tipos de custo dos dois centros", () => {
  const contratos: ContratoCusto[] = [contratoCusto("210", "MRN 3686 teste", [MAT([100, 100])]), contratoCusto("230", "MRN 3687 LT teste", [TER([10, 10])])];
  const base = { receita: [0, 0], retencoes: [0, 0], semNota: [0, 0] };
  const l210: LinhaDoResultado = { ...ficha("210", "MRN 3686 teste", "CONTRATO"), ...base, custo: [100, 100], pessoal: [0, 0] };
  const l230: LinhaDoResultado = { ...ficha("230", "MRN 3687 LT teste", "CONTRATO"), ...base, receita: [500, 500], custo: [10, 10], pessoal: [0, 0] };
  const juntas = juntarCentros([l210, l230]);
  const c = montarComposicao({ linhas: juntas, contratos, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]] });
  assert.equal(valorDe(c, "custos"), 220);
  assert.equal(valorDe(c, "custo-201"), 200);
  assert.equal(valorDe(c, "custo-202"), 20);
  assert.equal(valorDe(c, "custo-demais"), undefined);
  igualCentavos(valorDe(c, "resultado")!, resumir(juntas, [0, 1], LIQ).resultado);
});

test("composicao: o que nao for aberto por tipo vai para 'Demais tipos de custo' e a conta fecha", () => {
  const muitos: ContratoCusto[] = [contratoCusto("C9", "Contrato Nove", [1, 2, 3, 4, 5].map((k) => conta(`Tipo ${k}`, 30 + k, `30${k}`, `Tipo ${k}`, [10 * k, 10 * k])))];
  const linha: LinhaDoResultado = { ...ficha("C9", "Contrato Nove", "CONTRATO"), receita: [1000, 1000], retencoes: [0, 0], semNota: [0, 0], custo: [150, 150], pessoal: null };
  const c = montarComposicao({ linhas: [linha], contratos: muitos, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]], maxTipos: 3 });
  assert.equal(c.linhas.filter((l) => l.id.startsWith("custo-") && l.id !== "custo-demais").length, 3);
  assert.equal(valorDe(c, "custos"), 300);
  assert.equal(valorDe(c, "custo-demais"), 60, "os dois menores tipos: 2 x (10 + 20)");
  const folhas = c.linhas.filter((l) => l.pai === "Custos").map((l) => l.valores[0]);
  igualCentavos(folhas.reduce((s, v) => s + v, 0), 300);
});

test("composicao: com tres colunas (periodo, atual, anterior) 'o que mais subiu' usa as colunas pedidas e a primeira continua sendo o periodo inteiro", () => {
  const linhas = todasLinhas();
  const c = montarComposicao({ linhas, contratos: contratosBase, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1], [1], [0]] });
  assert.equal(valorDe(c, "custo-201", 0), 1600);
  assert.equal(valorDe(c, "custo-201", 1), 950);
  assert.equal(valorDe(c, "custo-201", 2), 650);
  const altas = maioresAltas(c, 3, 1, 2);
  assert.deepEqual(altas.map((a) => a.delta), [300, 300, 200]);
  assert.equal(altas[0].atual, 950);
  assert.equal(altas[0].anterior, 650);
  igualCentavos(valorDe(c, "resultado", 0)!, resumir(linhas, [0, 1], LIQ).resultado, "a primeira coluna fecha com o resultado do periodo escolhido");
});

test("composicao: o grupo 'Pessoal' do plano do Senior nao se confunde com a folha", () => {
  const contratos = [contratoCusto("C9", "Contrato Nove", [conta("Despesa de teste", 40, "401", "Pessoal", [10, 10]), conta("Material de teste", 41, "402", "Materiais", [5, 5])])];
  const linha: LinhaDoResultado = { ...ficha("C9", "Contrato Nove", "CONTRATO"), receita: [100, 100], retencoes: [0, 0], semNota: [0, 0], custo: [15, 15], pessoal: null };
  const c = montarComposicao({ linhas: [linha], contratos, meses: MESES, tipo: "todos", opcoes: LIQ, periodos: [[0, 1]] });
  const rotulo = c.linhas.find((l) => l.id === "custo-401")!.rotulo;
  assert.ok(rotulo.startsWith("Pessoal") && rotulo.includes("fora da folha"), rotulo);
  assert.equal(c.linhas.find((l) => l.id === "custo-402")!.rotulo, "Materiais");
  assert.equal(valorDe(c, "custos"), 30);
});

// ---------------------------------------------------------------- comparacoes que cabem no periodo escolhido

const ANO = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
const intervalo = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, k) => de + k);
/** "modo:meses atuais|meses anteriores", com dezembro (indice 11) em andamento. */
const comparacoes = (idx: number[]) => comparacoesPossiveis(ANO, idx, "2026-12").map((c) => `${c.modo}:${c.atual.join(",")}|${c.anterior.join(",")}`);

test("comparacoes: no periodo padrao (do primeiro mes ao ultimo fechado) nao ha 'periodo anterior', mas ha os ultimos 3 meses e o ultimo mes", () => {
  assert.deepEqual(comparacoes(intervalo(0, 10)), ["ultimos3:8,9,10|5,6,7", "ultimo:10|9"]);
});

test("comparacoes: periodo que cabe duas vezes compara tambem com o anterior, e essa e' a primeira opcao", () => {
  assert.deepEqual(comparacoes(intervalo(6, 10)), ["periodo:6,7,8,9,10|1,2,3,4,5", "ultimos3:8,9,10|5,6,7", "ultimo:10|9"]);
});

test("comparacoes: um mes so' compara com o mes anterior, sem repetir; o primeiro mes nao tem com o que comparar", () => {
  assert.deepEqual(comparacoes([10]), ["periodo:10|9"]);
  assert.deepEqual(comparacoes([0]), []);
  assert.deepEqual(comparacoes([]), []);
});

test("comparacoes: periodo de 3 meses nao repete os 'ultimos 3 meses'", () => {
  assert.deepEqual(comparacoes(intervalo(8, 10)), ["periodo:8,9,10|5,6,7", "ultimo:10|9"]);
});

test("comparacoes: o mes em andamento nao entra em 'ultimo mes' nem em 'ultimos 3 meses'", () => {
  assert.deepEqual(comparacoes(intervalo(9, 11)), ["periodo:9,10,11|6,7,8", "ultimo:10|9"], "out a dez com dezembro em andamento: o ultimo mes fechado e' novembro");
  assert.deepEqual(comparacoes([11]), ["periodo:11|10"], "so' o mes em andamento: so' a comparacao do periodo");
});

test("comparacoes: os 3 meses atuais precisam estar dentro do periodo escolhido", () => {
  assert.deepEqual(comparacoes(intervalo(9, 10)), ["periodo:9,10|7,8", "ultimo:10|9"], "2 meses escolhidos: nao ha 3 meses dentro do periodo");
});
