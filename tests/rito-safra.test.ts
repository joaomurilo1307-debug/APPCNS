// Rito, aba Comercial: faturamento por ANO DE ORIGEM dos contratos e ate quando o saldo a medir sustenta o faturamento (PURO). Dados inventados: nenhum nome, numero ou valor real.

import { test } from "node:test";
import assert from "node:assert/strict";
import { somaMes } from "../src/lib/medicao/competencia";
import { mesesDoAno } from "../src/lib/rito/calculos";
import { resumirCarteira, type ContratoMedicao } from "../src/lib/rito/carteira";
import {
  agruparCadastro, casarComCadastro, conferirComRito, corDaOrigem, HORIZONTE_EM_MESES, idadeDaOrigem, montarSafra, numerosDoContrato, origemDoContrato, projetarPorAno, projetarSaldo,
  RAMPA_DA_IDADE, rotulosDasIdades, seriesDaOrigem, siglaDoCentro, type CentroDaReceita, type DocumentoDoCadastro, type EntradaDaSafra,
} from "../src/lib/rito/safra";

const cent = (v: number): number => Math.round(v * 100);
const aprox = (a: number, b: number, tol = 1e-9): void => assert.ok(Math.abs(a - b) <= tol, `${a} difere de ${b}`);

// ---------------------------------------------------------------------------------------------------------------------------------- dados inventados
const ANO = 2026;
const MES_ATUAL = "2026-09"; // o Resultado e a medicao tem janeiro a setembro
const MESES = mesesDoAno(ANO).slice(0, 9);
const mensal = (v: number): number[] => MESES.map(() => v);
const centro = (codccu: string, nome: string, receita: number[], retencoes: number[] = [], tipo = "CONTRATO"): CentroDaReceita => ({ codccu, nome, tipo, receita, retencoes });
const serie = (porMes: Record<string, number>): { mes: string; valor: number }[] => Object.entries(porMes).map(([mes, valor]) => ({ mes, valor }));
const todosOsMeses = (valor: number, de = 1, ate = 9): Record<string, number> => Object.fromEntries(Array.from({ length: ate - de + 1 }, (_, i) => [`2026-${String(de + i).padStart(2, "0")}`, valor]));
const contrato = (numCtr: string, numOfi: string, codccu: string, nome: string, contratado: number, medido: number, inicio: string | null, s: { mes: string; valor: number }[]): ContratoMedicao => ({
  numCtr, numOfi, codccu, ccuNome: nome, maisDeUmCcu: false, inicio, valorContratado: contratado, valorMedido: medido, saldo: Math.round((contratado - medido) * 100) / 100, pct: contratado > 0 ? medido / contratado : 0, serie: s,
});
const doc = (identificacao: string, item: string, emissao: string | null, vigenciaFim: string | null, contratoTexto?: string): DocumentoDoCadastro => ({ identificacao, item, emissao, vigenciaFim, contrato: contratoTexto ?? null });

const CENTROS: CentroDaReceita[] = [
  centro("10", "ALFA CT 100/2022", mensal(100000), mensal(10000)), // 900.000 no periodo
  centro("20", "BETA CT 200/2023", mensal(50000), mensal(5000)), // 450.000
  centro("30", "GAMA CT 300/2026", [0, 0, 0, 0, 20000, 30000, 40000, 50000, 60000]), // 200.000
  centro("40", "DELTA CT 400/2021", mensal(10000)), // 90.000
  centro("50", "EPSILON PR 500/2026", mensal(5000)), // 45.000
  centro("60", "ZETA CT 600/2024", [0, 0, 0, 0, 0, 0, 0, 0, 1000]), // 1.000, sem cadastro nem Senior: sem data
  centro("99", "NUCLEO ADM", mensal(999999), [], "ADMINISTRATIVO"), // centro ADM nao entra
];
const CARTEIRA: ContratoMedicao[] = [
  contrato("1", "100/2022", "10", "ALFA CT 100/2022", 12000000, 9000000, "2022-04-25", serie(todosOsMeses(100000))), // saldo 3.000.000, ritmo 100.000
  contrato("2", "200/2023", "20", "BETA CT 200/2023", 5000000, 1000000, "2023-05-01", serie(todosOsMeses(50000))), // saldo 4.000.000, ritmo 50.000
  contrato("3", "300/2026", "30", "GAMA CT 300/2026", 1000000, 200000, "2026-03-10", serie({ "2026-05": 20000, "2026-06": 30000, "2026-07": 40000, "2026-08": 50000, "2026-09": 60000 })), // saldo 800.000, ritmo 50.000
  contrato("4", "400/2021", "40", "DELTA CT 400/2021", 800000, 800000, "2025-01-14", serie(todosOsMeses(10000, 1, 6))), // saldo 0
  contrato("5", "500/2026", "50", "EPSILON PR 500/2026", 600000, 100000, "2025-03-10", serie(todosOsMeses(10000, 1, 6))), // saldo 500.000, sem medicao em jul-set
  contrato("7", "700/2025", "70", "ETA CT 700/2025", 2000000, 2500000, "2024-01-02", []), // medido acima do contratado: saldo -500.000; sem receita
  contrato("8", "800/2026", "80", "THETA CT 800/2026", 0, 0, null, []), // sem valor, sem receita: nao aparece
];
const CADASTRO: DocumentoDoCadastro[] = [
  doc("ALFA CT 100/2022", "Contrato Inicial", "2022-04-25", "2026-05-31"),
  doc("ALFA CT 100/2022", "1º Aditivo", "2024-05-01", "2027-03-31"),
  doc("BETA CT 200/2023", "Contrato Inicial", "2023-05-01", "2031-03-31"),
  doc("GAMA CT 300/2026", "Contrato Inicial", "2026-03-10", "2029-07-31"),
  doc("DELTA CT 400/2021", "Contrato Inicial", "2021-08-11", "2026-08-11"),
];
const entrada = (extra: Partial<EntradaDaSafra> = {}): EntradaDaSafra => ({ centros: CENTROS, meses: MESES, ano: ANO, mesRef: 8, liquida: false, mesAtual: MES_ATUAL, carteira: CARTEIRA, cadastro: CADASTRO, ...extra });
const grupoDe = (s: ReturnType<typeof montarSafra>, ano: number | null) => s.grupos.find((g) => g.ano === ano);
const linhaDe = (s: ReturnType<typeof montarSafra>, codccu: string) => s.grupos.flatMap((g) => g.linhas).find((l) => l.codccu === codccu);
const finitos = (v: unknown, caminho = "raiz"): void => {
  if (typeof v === "number") assert.ok(Number.isFinite(v), `numero invalido em ${caminho}`);
  else if (Array.isArray(v)) v.forEach((x, i) => finitos(x, `${caminho}[${i}]`));
  else if (v && typeof v === "object" && !(v instanceof Set)) for (const [k, x] of Object.entries(v)) finitos(x, `${caminho}.${k}`);
};

// ---------------------------------------------------------------------------------------------------------------------------------- numeros e sigla
test("numeros do contrato: sem ano, sem zero a esquerda e sem o numero da OS", () => {
  assert.deepEqual(numerosDoContrato("ZETA CT 4821/2023"), ["4821"]);
  assert.deepEqual(numerosDoContrato("THETA CT 084/2024"), ["84"]);
  assert.deepEqual(numerosDoContrato("ALFA PR029/2025"), ["29"]);
  assert.deepEqual(numerosDoContrato("LAMBDA 640318275 OS 02/2026"), ["640318275"]);
  assert.deepEqual(numerosDoContrato("OS 001/2024"), [], "o numero depois de OS e' da OS, nao do contrato");
  assert.deepEqual(numerosDoContrato("SEM NUMERO 12/23"), [], "menos de 3 digitos nao identifica contrato");
  assert.deepEqual(numerosDoContrato(null), []);
});

test("sigla do cliente: as palavras do comeco, ate o tipo do documento ou o primeiro numero", () => {
  assert.deepEqual(siglaDoCentro("PM ALFAVILLE CT 026/2021"), ["PM", "ALFAVILLE"]);
  assert.deepEqual(siglaDoCentro("KAPPA CT 31870 NOR"), ["KAPPA"]);
  assert.deepEqual(siglaDoCentro("LAMBDA 640318275 OS 02/2026"), ["LAMBDA"]);
  assert.deepEqual(siglaDoCentro("CT 100/2022"), [], "sem cliente nao ha sigla");
});

// ---------------------------------------------------------------------------------------------------------------------------------- ligacao com o cadastro
test("cadastro: a assinatura e' a do contrato inicial e o prazo e' o do aditivo mais longo", () => {
  const [alfa] = agruparCadastro([
    doc("ALFA CT 100/2022", "1º Aditivo", "2021-01-01", "2028-12-31"), // aditivo com data anterior (dado errado): nao vale como assinatura
    doc("ALFA CT 100/2022", "Contrato Inicial", "2022-04-25", "2026-05-31"),
  ]);
  assert.equal(alfa.assinatura, "2022-04-25");
  assert.equal(alfa.prazo, "2028-12-31");
  assert.equal(alfa.documentos, 2);
  // sem marcar quem e' o inicial, vale a emissao mais antiga
  assert.equal(agruparCadastro([doc("BETA CT 200/2023", "", "2023-05-01", null), doc("BETA CT 200/2023", "", "2024-01-01", "2030-01-31")])[0].assinatura, "2023-05-01");
});

test("cadastro: datas invalidas e identificacao vazia sao ignoradas", () => {
  const g = agruparCadastro([doc("ALFA CT 100/2022", "Contrato Inicial", "25/04/2022", "sem data"), doc("", "Contrato Inicial", "2022-04-25", "2026-05-31")]);
  assert.equal(g.length, 1);
  assert.equal(g[0].assinatura, null);
  assert.equal(g[0].prazo, null);
});

test("casamento: sigla do cliente mais numero do contrato, mesmo com anos diferentes", () => {
  const cad = agruparCadastro([doc("ALFA CT 100/23", "Contrato Inicial", "2023-01-10", "2026-01-31"), doc("BETA CT 100/2023", "Contrato Inicial", "2023-02-01", "2026-02-28")]);
  const achados = casarComCadastro({ nome: "ALFA CT 100/2022" }, cad);
  assert.deepEqual(achados.map((c) => c.identificacao), ["ALFA CT 100/23"], "o numero 100 existe nos dois, a sigla separa");
  assert.deepEqual(casarComCadastro({ nome: "GAMA CT 100/2022" }, cad), [], "mesmo numero, outro cliente: nao casa");
  assert.deepEqual(casarComCadastro({ nome: "ALFA CT 999/2022" }, cad), [], "mesmo cliente, outro numero: nao casa");
  assert.deepEqual(casarComCadastro({ nome: "ALFA SEM NUMERO" }, cad), []);
});

test("casamento: o numero oficial do Senior tambem vale, e o 'contrato' do cadastro entra nas palavras", () => {
  const cad = agruparCadastro([doc("ID 2023/0007", "Contrato Inicial", "2023-03-01", "2027-03-01", "ALFA CT 700/2023")]);
  assert.deepEqual(casarComCadastro({ nome: "ALFA CT", referencias: ["CT 700/2023"] }, cad).map((c) => c.identificacao), ["ID 2023/0007"]);
});

test("casamento: o numero da OS nao liga o centro a um contrato que so' tem OS com o mesmo numero", () => {
  const cad = agruparCadastro([doc("LAMBDA OS 001/2024", "Contrato Inicial", "2024-02-01", "2025-02-01")]);
  assert.deepEqual(casarComCadastro({ nome: "LAMBDA 640318275 OS 02/2026", referencias: ["OS 001/2024"] }, cad), []);
  const o = origemDoContrato({ centro: { nome: "LAMBDA 640318275 OS 02/2026", referencias: ["OS 001/2024"] }, iniciosDoSenior: ["2020-07-13"], cadastro: cad });
  assert.equal(o.ano, 2020);
  assert.equal(o.fonte, "senior");
});

test("casamento: a sigla inteira tem que estar no cadastro, e centro sem sigla nao casa com ninguem", () => {
  const cad = agruparCadastro([doc("PM BETAVILLE CT 026/2021", "Contrato Inicial", "2021-03-01", "2026-03-01")]);
  assert.deepEqual(casarComCadastro({ nome: "PM ALFAVILLE CT 026/2021" }, cad), [], "PM e' comum aos dois, mas ALFAVILLE nao esta no cadastro: outro cliente");
  assert.equal(casarComCadastro({ nome: "PM BETAVILLE CT 026/2021" }, cad).length, 1);
  assert.deepEqual(casarComCadastro({ nome: "CT 026/2021" }, cad), [], "so' o tipo e o numero, sem cliente: nao casa com ninguem");
});

test("casamento: varios cadastros com o mesmo numero (uma unidade de cada) se separam pelas palavras do nome", () => {
  const cad = agruparCadastro([
    doc("KAPPA CT 31870/2025 NOR", "Contrato Inicial", "2025-02-10", "2027-02-28"),
    doc("KAPPA CT 31870/2025 SUL", "Contrato Inicial", "2025-02-10", "2028-03-31"),
    doc("KAPPA CT 31870/2025 LESTE", "Contrato Inicial", "2025-02-10", "2029-04-30"),
  ]);
  const prazo = (nome: string): string | null => origemDoContrato({ centro: { nome }, iniciosDoSenior: [], cadastro: cad }).prazo;
  assert.equal(prazo("KAPPA CT 31870 NOR"), "2027-02-28");
  assert.equal(prazo("KAPPA CT 31870 SUL"), "2028-03-31");
  assert.equal(prazo("KAPPA CT 31870 LESTE"), "2029-04-30");
  // sem palavra solta no nome, nao ha como separar: os tres valem juntos (assinatura mais antiga, prazo mais longo)
  assert.equal(casarComCadastro({ nome: "KAPPA CT 31870" }, cad).length, 3);
  assert.equal(prazo("KAPPA CT 31870"), "2029-04-30");
});

test("origem: o cadastro vale mais que o Senior; sem cadastro vale o inicio mais antigo do Senior; sem nada, sem data", () => {
  const cad = agruparCadastro(CADASTRO);
  const delta = origemDoContrato({ centro: { nome: "DELTA CT 400/2021" }, iniciosDoSenior: ["2025-01-14"], cadastro: cad });
  assert.deepEqual([delta.ano, delta.fonte, delta.data], [2021, "cadastro", "2021-08-11"]);
  const eps = origemDoContrato({ centro: { nome: "EPSILON PR 500/2026" }, iniciosDoSenior: ["2025-03-10", "2024-11-02", null, "lixo"], cadastro: cad });
  assert.deepEqual([eps.ano, eps.fonte, eps.prazo], [2024, "senior", null]);
  const nada = origemDoContrato({ centro: { nome: "ZETA CT 600/2024" }, iniciosDoSenior: [], cadastro: cad });
  assert.deepEqual([nada.ano, nada.fonte, nada.data], [null, null, null]);
});

// ---------------------------------------------------------------------------------------------------------------------------------- ate quando
test("saldo no ritmo: fim do saldo, ultima parcela com o resto e soma igual ao saldo", () => {
  const p = projetarSaldo({ saldo: 1000000, ritmo: 300000, mesAtual: "2026-09", prazo: null });
  assert.equal(p.situacao, "no-ritmo");
  assert.equal(p.fim, "2027-01");
  assert.deepEqual(p.agenda, [{ mes: "2026-10", valor: 300000 }, { mes: "2026-11", valor: 300000 }, { mes: "2026-12", valor: 300000 }, { mes: "2027-01", valor: 100000 }]);
  aprox(p.meses ?? 0, 1000000 / 300000);
  const exato = projetarSaldo({ saldo: 900000, ritmo: 300000, mesAtual: "2026-09", prazo: null });
  assert.equal(exato.fim, "2026-12", "tres meses cheios acabam em dezembro");
  assert.equal(exato.agenda.length, 3);
});

test("saldo limitado pelo prazo: o que passa do prazo fica de fora e e' dito", () => {
  const p = projetarSaldo({ saldo: 1000000, ritmo: 300000, mesAtual: "2026-09", prazo: "2026-11-30" });
  assert.equal(p.situacao, "limitado-pelo-prazo");
  assert.equal(p.fim, "2026-11");
  assert.equal(p.agenda.length, 2);
  assert.equal(p.alemDoPrazo, 400000);
  const noMes = projetarSaldo({ saldo: 500, ritmo: 100, mesAtual: "2026-09", prazo: "2026-09-30" });
  assert.deepEqual([noMes.situacao, noMes.agenda.length, noMes.alemDoPrazo, noMes.fim], ["limitado-pelo-prazo", 0, 500, "2026-09"], "prazo no proprio mes: nada mais a medir");
  // o saldo acaba em janeiro (4 meses) e o prazo e' em janeiro: cabe inteiro, nada passa do prazo
  const justo = projetarSaldo({ saldo: 1000000, ritmo: 300000, mesAtual: "2026-09", prazo: "2027-01-31" });
  assert.deepEqual([justo.situacao, justo.fim, justo.alemDoPrazo, justo.agenda.length], ["no-ritmo", "2027-01", 0, 4], "prazo no mes em que o saldo acaba nao limita");
  const umMesAntes = projetarSaldo({ saldo: 1000000, ritmo: 300000, mesAtual: "2026-09", prazo: "2026-12-31" });
  assert.deepEqual([umMesAntes.situacao, umMesAntes.fim, umMesAntes.alemDoPrazo, umMesAntes.agenda.length], ["limitado-pelo-prazo", "2026-12", 100000, 3], "prazo um mes antes do fim do saldo: o ultimo mes fica de fora");
});

test("saldo com prazo vencido: segue no ritmo e avisa; sem ritmo fica parado e avisa", () => {
  const medindo = projetarSaldo({ saldo: 600000, ritmo: 200000, mesAtual: "2026-09", prazo: "2026-05-31" });
  assert.deepEqual([medindo.situacao, medindo.prazoVencido, medindo.alemDoPrazo, medindo.fim, medindo.agenda.length], ["prazo-vencido", true, 0, "2026-12", 3]);
  const parado = projetarSaldo({ saldo: 600000, ritmo: 0, mesAtual: "2026-09", prazo: "2026-05-31" });
  assert.deepEqual([parado.situacao, parado.prazoVencido, parado.fim, parado.agenda.length], ["sem-medicao-recente", true, null, 0]);
  assert.equal(projetarSaldo({ saldo: 600000, ritmo: null, mesAtual: "2026-09", prazo: null }).situacao, "sem-medicao-recente");
});

test("saldo esgotado ou negativo: sem agenda, sem aviso de prazo", () => {
  for (const saldo of [0, -500000, 0.004]) {
    const p = projetarSaldo({ saldo, ritmo: 100000, mesAtual: "2026-09", prazo: "2026-01-31" });
    assert.deepEqual([p.situacao, p.agenda.length, p.prazoVencido, p.fim], ["esgotado", 0, false, null], `saldo ${saldo}`);
  }
});

test("saldo muito longo: passa do horizonte, sem data de fim, e a soma continua fechando", () => {
  const p = projetarSaldo({ saldo: 1000000, ritmo: 100, mesAtual: "2026-09", prazo: null });
  assert.equal(p.alemDoHorizonte, true);
  assert.equal(p.fim, null);
  assert.equal(p.agenda.length, HORIZONTE_EM_MESES);
  assert.equal(p.agenda.reduce((s, a) => s + cent(a.valor), 0), cent(1000000));
});

test("saldo no limite do horizonte: 120 meses ainda tem data de fim, 121 nao", () => {
  const noLimite = projetarSaldo({ saldo: 120000, ritmo: 1000, mesAtual: "2026-09", prazo: null });
  assert.deepEqual([noLimite.alemDoHorizonte, noLimite.agenda.length, noLimite.fim], [false, 120, somaMes("2026-09", 120)]);
  const passa = projetarSaldo({ saldo: 120000.01, ritmo: 1000, mesAtual: "2026-09", prazo: null });
  assert.deepEqual([passa.alemDoHorizonte, passa.agenda.length, passa.fim], [true, 120, null]);
  assert.equal(passa.agenda.reduce((s, a) => s + cent(a.valor), 0), cent(120000.01), "a agenda de 120 meses leva o saldo todo, com o resto na ultima parcela");
});

test("saldo: em qualquer combinacao a agenda mais o que passa do prazo e' o saldo, ao centavo", () => {
  const prazosFixos = [null, "2026-05-31", "2026-09-30", "2026-10-31", "2027-03-31", "2040-01-31", "2090-01-31"];
  // alem dos prazos fixos, um prazo um mes antes, no mes e um mes depois de o saldo acabar (e' ali que se erra por um mes)
  const prazosDoCaso = (saldo: number, ritmo: number | null): Array<string | null> => {
    if (ritmo === null || cent(ritmo) <= 0 || cent(saldo) <= 0) return prazosFixos;
    const n = Math.ceil(cent(saldo) / cent(ritmo));
    return n > 200 ? prazosFixos : [...prazosFixos, ...[-1, 0, 1].filter((d) => n + d >= 0).map((d) => `${somaMes("2026-09", n + d)}-28`)];
  };
  let casos = 0;
  for (const saldo of [0.01, 1, 99.99, 100, 1000, 123456.78, 12345678.9]) {
    for (const ritmo of [null, 0, 0.01, 33.33, 100, 250000.55, 99999999]) {
      for (const prazo of prazosDoCaso(saldo, ritmo)) {
        const p = projetarSaldo({ saldo, ritmo, mesAtual: "2026-09", prazo });
        casos++;
        const soma = p.agenda.reduce((s, a) => s + cent(a.valor), 0);
        if (p.situacao === "sem-medicao-recente") { assert.equal(soma, 0); assert.equal(p.alemDoPrazo, 0); continue; }
        assert.equal(soma + cent(p.alemDoPrazo), cent(saldo), `saldo ${saldo} ritmo ${ritmo} prazo ${prazo}`);
        assert.ok(p.agenda.length <= HORIZONTE_EM_MESES);
        p.agenda.forEach((a, i) => { assert.equal(a.mes, somaMes("2026-09", i + 1)); assert.ok(a.valor > 0, "nenhum mes vazio"); });
        if (p.fim !== null && p.agenda.length) assert.equal(p.fim, p.agenda[p.agenda.length - 1].mes, "o fim e' o ultimo mes com medicao");
      }
    }
  }
  assert.ok(casos > 300);
});

// ---------------------------------------------------------------------------------------------------------------------------------- a safra
test("safra: cada centro cai no ano de origem certo, com a fonte e o prazo", () => {
  const s = montarSafra(entrada());
  assert.deepEqual(s.grupos.map((g) => g.ano), [2021, 2022, 2023, 2024, 2025, 2026, null]);
  const alfa = linhaDe(s, "10")!;
  assert.deepEqual([alfa.origem.ano, alfa.origem.fonte, alfa.origem.prazo], [2022, "cadastro", "2027-03-31"]);
  assert.deepEqual([linhaDe(s, "40")!.origem.ano, linhaDe(s, "40")!.origem.fonte], [2021, "cadastro"]); // o cadastro (2021) vale mais que o inicio no Senior (2025)
  assert.deepEqual([linhaDe(s, "50")!.origem.ano, linhaDe(s, "50")!.origem.fonte], [2025, "senior"]);
  assert.deepEqual([linhaDe(s, "70")!.origem.ano, linhaDe(s, "70")!.origem.fonte], [2024, "senior"]); // so' na carteira: sem receita no ano
  assert.equal(linhaDe(s, "60")!.origem.ano, null);
  assert.equal(linhaDe(s, "80"), undefined, "sem valor e sem receita: nao aparece");
  assert.equal(linhaDe(s, "99"), undefined, "centro administrativo nao entra");
  assert.deepEqual(s.fontes, { cadastro: 4, senior: 2, semData: 1, comPrazo: 4 });
});

test("safra: o faturamento fecha com o total (bruto e liquido) e com o Resultado geral, ao centavo", () => {
  const bruto = montarSafra(entrada());
  assert.equal(bruto.total.noAno, 1686000);
  assert.equal(grupoDe(bruto, 2022)!.noAno, 900000);
  assert.equal(grupoDe(bruto, 2026)!.noAno, 200000);
  assert.equal(grupoDe(bruto, null)!.noAno, 1000);
  assert.equal(bruto.grupos.reduce((s, g) => s + cent(g.noAno), 0), cent(bruto.total.noAno));
  for (let i = 0; i < 12; i++) assert.equal(bruto.grupos.reduce((s, g) => s + cent(g.faturamento[i]), 0), cent(bruto.total.faturamento[i]), `mes ${i + 1}`);
  aprox(bruto.grupos.reduce((s, g) => s + (g.participacao ?? 0), 0), 1, 1e-12);
  // o mesmo calculo, feito a parte: receita (menos retencao, no liquido) dos centros de contrato, mes a mes
  const doRito = (liquida: boolean): number[] => mesesDoAno(ANO).map((m) => { const i = MESES.indexOf(m); return i < 0 ? 0 : CENTROS.filter((c) => c.tipo === "CONTRATO").reduce((s, c) => s + cent(c.receita[i] - (liquida ? (c.retencoes[i] ?? 0) : 0)), 0) / 100; });
  assert.deepEqual(conferirComRito(bruto, doRito(false)), { fecha: true, diferenca: 0 });
  const liquido = montarSafra(entrada({ liquida: true }));
  assert.equal(liquido.total.noAno, 1551000);
  assert.deepEqual(conferirComRito(liquido, doRito(true)), { fecha: true, diferenca: 0 });
  // um centavo de diferenca no Resultado e' visto
  const torto = doRito(false); torto[3] += 0.01;
  assert.deepEqual(conferirComRito(bruto, torto), { fecha: false, diferenca: -0.01 });
});

test("safra: so' conta janeiro ate o mes de referencia; o que vem depois fica no grafico mas fora do periodo", () => {
  const ate = montarSafra(entrada({ mesRef: 5 })); // junho
  assert.equal(grupoDe(ate, 2026)!.noAno, 50000); // gama: mai 20.000 + jun 30.000
  assert.equal(grupoDe(ate, 2026)!.faturamento[8], 60000, "o faturamento de setembro continua na serie mensal");
  assert.equal(montarSafra(entrada({ mesRef: -3 })).total.noAno, 100000 + 50000 + 10000 + 5000, "mes de referencia negativo vale janeiro");
  assert.equal(montarSafra(entrada({ mesRef: 40 })).total.noAno, 1686000, "mes de referencia alto vale dezembro");
});

test("safra: meses depois do mes atual nao entram no ritmo, e ano que ainda nao comecou nao tem ritmo", () => {
  // visto em dezembro, mas a medicao so' vai ate setembro: o ritmo sao os 3 ultimos meses COM dado (jul, ago e set)
  const dez = montarSafra(entrada({ mesRef: 11 }));
  assert.equal(linhaDe(dez, "30")!.ritmo, 50000, "gama: (40.000 + 50.000 + 60.000) / 3");
  assert.equal(linhaDe(dez, "10")!.ritmo, 100000);
  // 2027 ainda nao tem medicao: nenhum ritmo, saldo todo sem medicao recente
  const futuro = montarSafra(entrada({ ano: 2027, meses: mesesDoAno(2027).slice(0, 2), centros: [centro("10", "ALFA CT 100/2022", [1, 1])], mesRef: 1 }));
  assert.equal(futuro.total.ritmo, null);
  assert.equal(futuro.total.cobertura, null);
  assert.equal(linhaDe(futuro, "10")!.situacao, "sem-medicao-recente");
  assert.equal(futuro.total.saldoSemMedicao, 8300000, "sem ritmo, todo o saldo positivo (3.000.000 + 4.000.000 + 800.000 + 500.000) fica como sem medicao recente");
  assert.equal(futuro.total.saldo, 7800000, "o contrato medido acima (-500.000) continua reduzindo o saldo total");
  assert.deepEqual(futuro.total.conciliacao, { noGrafico: 0, semMedicaoRecente: 8300000, alemDoPrazo: 0, medidoAcima: -500000 });
});

test("safra: dois contratos do Senior no mesmo centro somam o ritmo, e o fim e' o do que dura mais", () => {
  const dois = [
    contrato("11", "110/2024", "10", "ALFA CT 100/2022", 3000000, 1800000, "2024-01-10", serie(todosOsMeses(100000))), // saldo 1.200.000 a 100.000 por mes: 12 meses
    contrato("12", "120/2024", "10", "ALFA CT 100/2022", 1000000, 700000, "2024-06-10", serie(todosOsMeses(50000))), // saldo 300.000 a 50.000 por mes: 6 meses
  ];
  const alfa = linhaDe(montarSafra(entrada({ carteira: dois, cadastro: [] })), "10")!;
  assert.deepEqual(alfa.contratosSenior, ["11", "12"]);
  assert.equal(alfa.saldo, 1500000);
  assert.equal(alfa.ritmo, 150000);
  assert.equal(alfa.fim, "2027-09", "manda o contrato que dura mais: 12 meses a partir de setembro");
  assert.equal(alfa.agenda.length, 12);
  assert.equal(alfa.agenda[0].valor, 150000);
  assert.equal(alfa.agenda[6].valor, 100000, "depois do sexto mes so' o contrato maior continua");
  assert.equal(alfa.agenda.reduce((s, a) => s + cent(a.valor), 0), cent(1500000));
  assert.deepEqual([alfa.origem.ano, alfa.origem.fonte], [2024, "senior"], "o inicio mais antigo entre os dois contratos");
});

test("safra: de anos anteriores e a parte do faturamento", () => {
  const s = montarSafra(entrada());
  assert.equal(s.total.deAnosAnteriores.valor, 90000 + 900000 + 450000 + 0 + 45000);
  aprox(s.total.deAnosAnteriores.participacao ?? 0, 1485000 / 1686000, 1e-12);
  assert.equal(montarSafra(entrada({ ano: 2027, meses: mesesDoAno(2027).slice(0, 2), centros: [centro("10", "ALFA CT 100/2022", [1, 1])], carteira: [], mesAtual: "2027-02", mesRef: 1 })).total.deAnosAnteriores.participacao, 1, "todo o faturamento de 2027 e' de contrato antigo");
});

test("safra: ate quando, contrato a contrato", () => {
  const s = montarSafra(entrada());
  const alfa = linhaDe(s, "10")!; // saldo 3.000.000 a 100.000 por mes = 30 meses, mas o prazo do cadastro e' marco de 2027
  assert.deepEqual([alfa.situacao, alfa.fim, alfa.ritmo, alfa.saldo, alfa.alemDoPrazo, alfa.agenda.length], ["limitado-pelo-prazo", "2027-03", 100000, 3000000, 2400000, 6]);
  const beta = linhaDe(s, "20")!;
  assert.deepEqual([beta.situacao, beta.fim, beta.alemDoPrazo, beta.agenda.length], ["limitado-pelo-prazo", "2031-03", 1300000, 54]);
  const gama = linhaDe(s, "30")!; // 800.000 a 50.000 por mes (media jul-set) = 16 meses, dentro do prazo
  assert.deepEqual([gama.situacao, gama.fim, gama.ritmo, gama.alemDoPrazo, gama.agenda.length], ["no-ritmo", "2028-01", 50000, 0, 16]);
  const eps = linhaDe(s, "50")!; // sem medicao em jul-set: saldo parado
  assert.deepEqual([eps.situacao, eps.fim, eps.saldoSemMedicao, eps.agenda.length], ["sem-medicao-recente", null, 500000, 0]);
  const delta = linhaDe(s, "40")!; // saldo zero: nada a medir, mesmo com o prazo vencido
  assert.deepEqual([delta.situacao, delta.saldoVencido, delta.fim], ["esgotado", 0, null]);
  const g2022 = grupoDe(s, 2022)!;
  assert.deepEqual([g2022.fim, g2022.prazo, g2022.saldo, g2022.ritmo], ["2027-03", "2027-03-31", 3000000, 100000]);
});

test("safra: o saldo se concilia em quatro partes que somam o saldo da carteira", () => {
  const s = montarSafra(entrada());
  assert.equal(s.total.saldo, 7800000);
  assert.equal(s.total.saldo, resumirCarteira(CARTEIRA).saldo, "o mesmo saldo da aba Carteira");
  assert.deepEqual(s.total.conciliacao, { noGrafico: 4100000, semMedicaoRecente: 500000, alemDoPrazo: 3700000, medidoAcima: -500000 });
  const c = s.total.conciliacao;
  assert.equal(cent(c.noGrafico) + cent(c.semMedicaoRecente) + cent(c.alemDoPrazo) + cent(c.medidoAcima), cent(s.total.saldo));
  assert.equal(s.grupos.reduce((a, g) => a + cent(g.saldo), 0), cent(s.total.saldo));
  assert.equal(s.total.ritmo, 200000, "o ritmo do conjunto e' o da aba Carteira (media dos ultimos 3 meses medidos)");
  assert.equal(s.total.cobertura, 39);
  assert.equal(s.total.saldoSemMedicao, 500000);
});

test("safra: a medicao do ritmo so' usa meses com dado ate o mes de referencia", () => {
  const maisCedo = montarSafra(entrada({ mesRef: 5 })); // a media vai de abril a junho: gama mediu 0, 20.000 e 30.000; epsilon ainda media 10.000 por mes
  assert.equal(linhaDe(maisCedo, "30")!.ritmo, 16666.67, "abril conta como mes com dado, mesmo sem medicao: (0 + 20.000 + 30.000) / 3");
  assert.equal(linhaDe(maisCedo, "50")!.ritmo, 10000);
  assert.equal(linhaDe(maisCedo, "50")!.situacao, "no-ritmo", "ate junho o saldo do epsilon ainda estava sendo medido");
  assert.equal(linhaDe(montarSafra(entrada()), "50")!.situacao, "sem-medicao-recente", "em setembro ja nao esta");
});

test("safra: faixas de idade, rotulos e cores", () => {
  assert.deepEqual([2026, 2027, 2025, 2022, 2010].map((a) => idadeDaOrigem(a, 2026)), [0, 0, 1, 4, 4]);
  assert.equal(idadeDaOrigem(null, 2026), null);
  assert.equal(corDaOrigem(2026, 2026), RAMPA_DA_IDADE[0]);
  assert.equal(corDaOrigem(1999, 2026), RAMPA_DA_IDADE[4]);
  assert.deepEqual(rotulosDasIdades([{ ano: 2023 }, { ano: 2026 }], 2026), ["2026", "2025", "2024", "2023", "2022"]);
  assert.deepEqual(rotulosDasIdades([{ ano: 2021 }], 2026), ["2026", "2025", "2024", "2023", "2022 ou antes"]);
  // a rampa vai do claro (novo) ao escuro (antigo): luminosidade estritamente decrescente
  const luz = (hex: string): number => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  RAMPA_DA_IDADE.slice(1).forEach((c, i) => assert.ok(luz(c) < luz(RAMPA_DA_IDADE[i]), `${c} mais escuro que ${RAMPA_DA_IDADE[i]}`));
});

test("grafico: uma serie por faixa de idade, de baixo para cima, somando o faturamento de cada mes", () => {
  const s = montarSafra(entrada());
  const series = seriesDaOrigem(s.grupos, ANO);
  assert.deepEqual(series.map((x) => [x.id, x.rotulo]), [["idade-4", "2022 ou antes"], ["idade-3", "2023"], ["idade-1", "2025"], ["idade-0", "2026"], ["sem-data", "Sem data de início"]]);
  assert.deepEqual(series.map((x) => x.cor), [RAMPA_DA_IDADE[4], RAMPA_DA_IDADE[3], RAMPA_DA_IDADE[1], RAMPA_DA_IDADE[0], "#9aa5b1"]);
  assert.equal(series[0].valores[0], 110000, "2021 (delta, 10.000) e 2022 (alfa, 100.000) se juntam na faixa mais antiga");
  for (let i = 0; i < 12; i++) assert.equal(series.reduce((a, x) => a + cent(x.valores[i]), 0), cent(s.total.faturamento[i]), `mes ${i + 1}`);
});

test("grafico do que vem: por ano civil, por faixa de idade, somando o que cabe no ritmo e no prazo", () => {
  const s = montarSafra(entrada());
  const p = projetarPorAno(s.grupos, ANO, MES_ATUAL);
  assert.deepEqual(p.colunas.map((c) => c.rotulo), ["out–dez/26", "2027", "2028", "2029", "2030", "2031"]);
  assert.deepEqual(p.series.map((x) => x.id), ["idade-4", "idade-3", "idade-0"]);
  assert.deepEqual(p.series.find((x) => x.id === "idade-4")!.valores, [300000, 300000, 0, 0, 0, 0]); // alfa: out/26 a mar/27
  assert.deepEqual(p.series.find((x) => x.id === "idade-3")!.valores, [150000, 600000, 600000, 600000, 600000, 150000]); // beta: out/26 a mar/31
  assert.deepEqual(p.series.find((x) => x.id === "idade-0")!.valores, [150000, 600000, 50000, 0, 0, 0]); // gama: out/26 a jan/28
  assert.deepEqual(p.porColuna, [600000, 1500000, 650000, 600000, 600000, 150000]);
  assert.equal(p.total, s.total.conciliacao.noGrafico);
  // passando de 3 colunas, a ultima junta os anos seguintes
  const curta = projetarPorAno(s.grupos, ANO, MES_ATUAL, 3);
  assert.deepEqual(curta.colunas.map((c) => c.rotulo), ["out–dez/26", "2027", "2028+"]);
  assert.equal(curta.colunas[2].rotuloLongo, "2028 em diante");
  assert.deepEqual(curta.porColuna, [600000, 1500000, 2000000]);
  assert.equal(curta.total, p.total);
  // com o mes atual em dezembro o primeiro ano e' o proximo, inteiro
  const dez = projetarPorAno(montarSafra(entrada({ mesAtual: "2026-12" })).grupos, ANO, "2026-12");
  assert.equal(dez.colunas[0].rotulo, "2027");
});

// ---------------------------------------------------------------------------------------------------------------------------------- cenarios de falha
test("falha: sem centros, sem carteira e sem cadastro nada quebra e nada vira NaN", () => {
  const vazio = montarSafra(entrada({ centros: [], meses: [], carteira: [], cadastro: [] }));
  assert.deepEqual(vazio.grupos, []);
  assert.equal(vazio.total.noAno, 0);
  assert.equal(vazio.total.deAnosAnteriores.participacao, null);
  assert.equal(vazio.total.ritmo ?? 0, 0);
  assert.equal(vazio.total.cobertura, null, "sem ritmo nao ha cobertura (o mesmo da aba Carteira)");
  assert.deepEqual(seriesDaOrigem(vazio.grupos, ANO), []);
  assert.deepEqual(projetarPorAno(vazio.grupos, ANO, MES_ATUAL), { colunas: [], series: [], porColuna: [], total: 0 });
  finitos(vazio);
  finitos(montarSafra(entrada()));
});

test("falha: sem o cadastro do Comercial todos os anos vem do Senior, sem prazo, e ninguem some", () => {
  const s = montarSafra(entrada({ cadastro: [] }));
  assert.equal(s.total.noAno, 1686000);
  assert.deepEqual(s.fontes, { cadastro: 0, senior: 6, semData: 1, comPrazo: 0 });
  assert.equal(linhaDe(s, "10")!.origem.ano, 2022); // inicio no Senior
  assert.equal(linhaDe(s, "40")!.origem.ano, 2025);
  assert.equal(s.total.conciliacao.alemDoPrazo, 0, "sem prazo nao ha o que passe do prazo");
  assert.equal(linhaDe(s, "10")!.situacao, "no-ritmo");
});

test("falha: sem a carteira o faturamento continua, o saldo fica zerado e nada tem 'ate quando'", () => {
  const s = montarSafra(entrada({ carteira: [] }));
  assert.equal(s.total.noAno, 1686000);
  assert.equal(s.total.saldo, 0);
  assert.equal(s.total.ritmo ?? 0, 0);
  assert.equal(s.total.cobertura, null);
  assert.ok(s.grupos.every((g) => g.fim === null));
  assert.deepEqual(s.grupos.map((g) => g.ano), [2021, 2022, 2023, 2026, null]);
  assert.equal(linhaDe(s, "10")!.origem.ano, 2022, "o cadastro ainda da o ano");
  assert.equal(linhaDe(s, "50")!.origem.ano, null, "sem cadastro e sem Senior fica sem data");
  finitos(s);
});

test("falha: receita mais curta que os meses, retencao ausente e centro repetido nao quebram a soma", () => {
  const curto = centro("10", "ALFA CT 100/2022", [100, 100]); // so' 2 meses de receita
  const repetido = centro("10", "ALFA CT 100/2022", mensal(1)); // o mesmo centro de novo: soma
  const s = montarSafra(entrada({ centros: [curto, repetido], carteira: [], cadastro: [], liquida: true }));
  assert.equal(s.total.noAno, 209, "dois meses de 100 do centro curto e nove de 1 do repetido");
  assert.equal(s.grupos.length, 1);
  assert.equal(s.grupos[0].linhas.length, 1);
});

test("falha: ano de origem depois do ano visto cai na faixa mais nova, sem erro", () => {
  const cad = [doc("ALFA CT 100/2022", "Contrato Inicial", "2027-02-01", null)]; // data errada, no futuro
  const s = montarSafra(entrada({ cadastro: cad }));
  assert.equal(linhaDe(s, "10")!.origem.ano, 2027);
  const series = seriesDaOrigem(s.grupos, ANO);
  assert.ok(series.some((x) => x.id === "idade-0" && x.valores[0] >= 100000));
  finitos(s);
});

test("falha: dois cadastros iguais no nome e no numero valem juntos (assinatura mais antiga, prazo mais longo)", () => {
  const cad = [doc("ALFA CT 100/2022", "Contrato Inicial", "2022-04-25", "2026-05-31"), doc("ALFA CT 100 REVISADO", "Contrato Inicial", "2021-12-01", "2029-12-31")];
  const s = montarSafra(entrada({ cadastro: cad }));
  const alfa = linhaDe(s, "10")!;
  assert.deepEqual([alfa.origem.ano, alfa.origem.prazo, alfa.origem.casados.length], [2021, "2029-12-31", 2]);
});
