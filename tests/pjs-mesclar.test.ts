// Mescla do PJ da sede (PURO): pessoas definidas, quais notas do Senior saem de Custos e como tirar sem contar duas vezes no Resultado. Dados inventados.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chaveFornecedor, chavePessoa, descontarNotasPj, ehContaPjSede, faixasDasPessoas, fornecedoresEmConflito, lerCodigosFornecedor, notasPjADescontar, validarPessoaPj,
  type AjusteNotaPj, type NotaDoSenior,
} from "../src/lib/pjs/mesclar";
import { contratosNaBase, type ContratoCusto } from "../src/lib/custos/agregacao";
import { montarLinhas, type CentroDaApi } from "../src/lib/resultado/montar";

const PJ = "Serviços Terceiros PJ";
const ehPj = (c: string) => c === PJ;

test("chaves: nome sem acento, caixa e espaco extra; codigo de fornecedor sem zeros a esquerda", () => {
  assert.equal(chavePessoa("  Fulana   DE Tál "), "fulana de tal");
  assert.equal(chavePessoa("Beltrano"), chavePessoa("beltrano"));
  assert.equal(chaveFornecedor("0625473"), "625473");
  assert.equal(chaveFornecedor(625473), "625473");
  assert.equal(chaveFornecedor(" 12 "), "12");
  assert.equal(chaveFornecedor("A12"), "A12");
});

test("ehContaPjSede: honorario de PJ (84) e de PF (83) e os espelhos 'R - ...'; nao pega reembolso nem outras contas", () => {
  for (const ok of ["Serviços Terceiros PJ", "servicos terceiros pj", "Serviços Terceiros PF", "R - Servicos Terceiros PF", "R - Servicos Terceiros PJ"]) assert.equal(ehContaPjSede(ok), true, ok);
  for (const no of ["Despesas Reembolsáveis", "Aluguel", "Pedágio", "Serviços Terceiros", "R - Pedagio", ""]) assert.equal(ehContaPjSede(no), false, no);
});

test("lerCodigosFornecedor: aceita texto e lista, tira repeticao e zeros, recusa o que nao e' codigo", () => {
  assert.deepEqual(lerCodigosFornecedor("700001, 700002"), ["700001", "700002"]);
  assert.deepEqual(lerCodigosFornecedor("0700001 700001;700002"), ["700001", "700002"]);
  assert.deepEqual(lerCodigosFornecedor(["12", 34, " 12 "]), ["12", "34"]);
  assert.deepEqual(lerCodigosFornecedor(""), []);
  assert.deepEqual(lerCodigosFornecedor(null), []);
  assert.equal(lerCodigosFornecedor("abc"), null);
  assert.equal(lerCodigosFornecedor("1234567890"), null, "mais de 9 digitos");
  assert.equal(lerCodigosFornecedor(12.5), null);
});

test("validarPessoaPj: arruma os espacos, calcula a chave e junta todos os erros", () => {
  const r = validarPessoaPj({ nome: "  Fulana   de Tal ", razaoSocial: " Empresa Teste LTDA ", codFors: "700001, 0700002" });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.dados, { nome: "Fulana de Tal", chave: "fulana de tal", razaoSocial: "Empresa Teste LTDA", codFors: ["700001", "700002"], ativo: true });

  const sem = validarPessoaPj({ nome: "Beltrano", ativo: false });
  assert.equal(sem.ok, true);
  if (sem.ok) assert.deepEqual([sem.dados.codFors, sem.dados.razaoSocial, sem.dados.ativo], [[], null, false], "pessoa sem fornecedor (sem nota) vale");

  const ruim = validarPessoaPj({ nome: "X", codFors: "12a" });
  assert.equal(ruim.ok, false);
  if (!ruim.ok) assert.equal(ruim.erros.length, 2);

  const demais = validarPessoaPj({ nome: "Fulano", codFors: Array.from({ length: 11 }, (_, i) => String(100 + i)) });
  assert.equal(demais.ok, false);
});

test("fornecedoresEmConflito: um fornecedor so' pode ser de uma pessoa", () => {
  const outras = [{ chave: "a", codFors: ["700001"] }, { chave: "b", codFors: ["700002", "700003"] }];
  assert.deepEqual(fornecedoresEmConflito(["0700002", "999"], outras, "c"), ["700002"]);
  assert.deepEqual(fornecedoresEmConflito(["700001"], outras, "a"), [], "a propria pessoa nao conta como conflito");
  assert.deepEqual(fornecedoresEmConflito([], outras, "c"), []);
});

test("faixasDasPessoas: do primeiro ao ultimo mes lancado, sem diferenca de acento ou caixa", () => {
  const f = faixasDasPessoas([
    { mes: "2026-09", pessoa: "Fulana de Tal" },
    { mes: "2026-08", pessoa: "fulana de tál" },
    { mes: "2026-11", pessoa: "Fulana  de Tal" },
    { mes: "2026-10", pessoa: "Beltrano" },
  ]);
  assert.deepEqual(f.get("fulana de tal"), { de: "2026-08", ate: "2026-11" });
  assert.deepEqual(f.get("beltrano"), { de: "2026-10", ate: "2026-10" });
  assert.equal(f.size, 2);
});

// ------------------------------------------------------------------------------------------------ quais notas saem

const nota = (extra: Partial<NotaDoSenior>): NotaDoSenior => ({ codccu: "102295", conta: PJ, codFor: "700001", mesPagamento: "2026-08", mesNota: "2026-08", valor: 1000, ...extra });
const base = {
  faixas: new Map([["fulana de tal", { de: "2026-08", ate: "2026-10" }], ["beltrano", { de: "2026-09", ate: "2026-09" }]]),
  pessoaDoFornecedor: new Map([["700001", "fulana de tal"], ["700002", "beltrano"]]),
  ehContaPj: ehPj,
  competenciaFiscalAtiva: true,
};

test("notas que saem de Custos: so' a conta do PJ, de fornecedor ligado, com competencia dentro dos meses lancados", () => {
  const notas: NotaDoSenior[] = [
    nota({ valor: 1000 }), // ago, dentro
    nota({ codFor: "0700001", mesPagamento: "2026-09", mesNota: "2026-09", valor: 500 }), // set, codigo com zero a esquerda
    nota({ codccu: "13", mesPagamento: "2026-09", mesNota: "2026-09", valor: 500 }), // set, a mesma pessoa rateada em outro centro
    nota({ mesPagamento: "2026-11", mesNota: "2026-11", valor: 700 }), // nov: depois do ultimo mes lancado, fica em Custos
    nota({ mesPagamento: "2026-07", mesNota: "2026-07", valor: 300 }), // jul: antes do primeiro, fica
    nota({ conta: "Despesas Reembolsáveis", valor: 200 }), // outra conta do mesmo fornecedor, fica
    nota({ codFor: "700009", valor: 900 }), // fornecedor sem ligacao, fica
    nota({ codFor: "700002", mesPagamento: "2026-10", mesNota: "2026-10", valor: 400 }), // pessoa lancada so' em set: out fica
  ];
  const r = notasPjADescontar({ ...base, notas });
  assert.deepEqual(
    r.map((a) => [a.codccu, a.base, a.mes, a.valor]),
    [
      ["102295", "competencia", "2026-08", 1000],
      ["102295", "pagamento", "2026-08", 1000],
      ["102295", "competencia", "2026-09", 500],
      ["102295", "pagamento", "2026-09", 500],
      ["13", "competencia", "2026-09", 500],
      ["13", "pagamento", "2026-09", 500],
    ],
  );
});

test("nota paga depois da competencia: sai no mes do pagamento (base de pagamento) e no mes da nota (base de competencia)", () => {
  const notas: NotaDoSenior[] = [nota({ mesPagamento: "2026-09", mesNota: "2026-08", valor: 800 }), nota({ mesPagamento: "2026-10", mesNota: null, valor: 100 })];
  const com = notasPjADescontar({ ...base, notas });
  assert.deepEqual(com.map((a) => [a.base, a.mes, a.valor]), [["competencia", "2026-08", 800], ["pagamento", "2026-09", 800], ["competencia", "2026-10", 100], ["pagamento", "2026-10", 100]]);
  const sem = notasPjADescontar({ ...base, notas, competenciaFiscalAtiva: false });
  assert.deepEqual(sem.map((a) => [a.base, a.mes, a.valor]), [["competencia", "2026-09", 800], ["pagamento", "2026-09", 800], ["competencia", "2026-10", 100], ["pagamento", "2026-10", 100]], "sem competencia fiscal as duas bases usam o pagamento");
});

test("sem pessoa ligada, sem lancamento do DP ou sem notas, nao sai nada", () => {
  const notas = [nota({})];
  assert.deepEqual(notasPjADescontar({ ...base, notas, pessoaDoFornecedor: new Map() }), []);
  assert.deepEqual(notasPjADescontar({ ...base, notas, faixas: new Map() }), []);
  assert.deepEqual(notasPjADescontar({ ...base, notas: [] }), []);
});

// ------------------------------------------------------------------------------------------------ tirar das series de custo

const iso = (m: number) => `2026-${String(m).padStart(2, "0")}-01T00:00:00.000Z`;
const serie = (v: number[]) => v.map((valor, i) => ({ competencia: iso(8 + i), valor }));
const contaDe = (nome: string, pag: number[], comp?: number[]) => ({
  contaFinanceira: nome, total: pag.reduce((a, b) => a + b, 0), codigo: 84, grupoCodigo: "g", grupoNome: "Grupo", reembolsavel: false, inativa: false,
  meses: serie(pag), ...(comp ? { mesesCompetencia: serie(comp) } : {}),
});
const contratoDe = (codccu: string, contas: ReturnType<typeof contaDe>[]) =>
  ({ codccu, contrato: `${codccu} - X`, nome: `Centro ${codccu}`, teamId: null, teamName: null, projectName: null, totalGeral: contas.reduce((s, c) => s + c.total, 0), ultimaCompetencia: null, contas }) as unknown as ContratoCusto;

const ajustes: AjusteNotaPj[] = [
  { codccu: "102295", conta: PJ, base: "pagamento", mes: "2026-08", valor: 1000 },
  { codccu: "102295", conta: PJ, base: "pagamento", mes: "2026-09", valor: 500 },
  { codccu: "102295", conta: PJ, base: "competencia", mes: "2026-08", valor: 1500 },
];

test("descontarNotasPj: tira so' a conta e o centro do ajuste, nas duas bases, sem mexer na entrada", () => {
  const entrada = [contratoDe("102295", [contaDe(PJ, [1200, 700, 300], [1600, 700, 100]), contaDe("Aluguel", [50, 50, 50])]), contratoDe("13", [contaDe(PJ, [999, 999, 999])])];
  const copia = JSON.parse(JSON.stringify(entrada));
  const r = descontarNotasPj(entrada, ajustes);
  assert.deepEqual(entrada, copia, "a entrada nao muda");
  const contas = r[0].contas;
  assert.deepEqual(contas[0].meses.map((m) => m.valor), [200, 200, 300]);
  assert.equal(contas[0].total, 700);
  assert.deepEqual(contas[0].mesesCompetencia?.map((m) => m.valor), [100, 700, 100]);
  assert.deepEqual(contas[1], entrada[0].contas[1], "outra conta do mesmo centro fica igual");
  assert.equal(r[0].totalGeral, entrada[0].totalGeral - 1500);
  assert.equal(r[1], entrada[1], "outro centro fica igual (o mesmo objeto)");
});

test("descontarNotasPj: sem serie de competencia na conta, a base de competencia usa a de pagamento ja ajustada; sem ajustes devolve a mesma lista", () => {
  const entrada = [contratoDe("102295", [contaDe(PJ, [1200, 700, 300])])];
  const r = descontarNotasPj(entrada, ajustes);
  assert.equal(r[0].contas[0].mesesCompetencia, undefined);
  assert.deepEqual(contratosNaBase(r, "competencia")[0].contas[0].meses.map((m) => m.valor), [200, 200, 300]);
  assert.equal(descontarNotasPj(entrada, []), entrada);
});

// ------------------------------------------------------------------------------------------------ o Resultado: conta uma vez so'

test("Resultado: o PJ conta uma vez so' (valor do DP em Pessoal, nota do Senior fora de Custos) e o mes que o DP nao lancou fica com a nota", () => {
  const MESES = ["2026-08", "2026-09", "2026-10"];
  const centro = (pessoal: number[]): CentroDaApi => ({
    codccu: "102295", nome: "Centro 102295", tipo: "CONTRATO", status: "ATIVO", area: "AMBIENTAL", cliente: null, numero: null, objeto: null, vigenciaInicio: null, vigenciaFim: null, valorContrato: null,
    receita: [0, 0, 0], retencoes: [0, 0, 0], semNota: [0, 0, 0], pessoal,
  });
  // o Senior tem a nota do PJ nos tres meses (10.000 cada); o DP lancou so' ago e set (9.800 cada)
  const custos = [contratoDe("102295", [contaDe(PJ, [10000, 10000, 10000], [10000, 10000, 10000]), contaDe("Aluguel", [100, 100, 100], [100, 100, 100])])];
  const notas: NotaDoSenior[] = MESES.map((m) => nota({ mesPagamento: m, mesNota: m, valor: 10000 }));
  const faixas = new Map([["fulana de tal", { de: "2026-08", ate: "2026-09" }]]);
  const aj = notasPjADescontar({ ...base, faixas, notas });
  const pessoalDp = [9800, 9800, 0];

  const soma = (l: { custo: number[]; pessoal: number[] | null }) => l.custo.map((v, i) => Math.round((v + (l.pessoal?.[i] ?? 0)) * 100) / 100);
  for (const baseMes of ["pagamento", "competencia"] as const) {
    const antes = montarLinhas([centro(pessoalDp)], custos, MESES, { base: baseMes, tipo: "todos" })[0];
    const depois = montarLinhas([centro(pessoalDp)], descontarNotasPj(custos, aj), MESES, { base: baseMes, tipo: "todos" })[0];
    assert.deepEqual(soma(antes), [19900, 19900, 10100], `${baseMes}: sem a mescla o mesmo gasto contava duas vezes`);
    assert.deepEqual(depois.custo, [100, 100, 10100], `${baseMes}: so' a nota de out (sem lancamento do DP) fica em Custos`);
    assert.deepEqual(soma(depois), [9900, 9900, 10100], `${baseMes}: PJ conta uma vez`);
  }
});
